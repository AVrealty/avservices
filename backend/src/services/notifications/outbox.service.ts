import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, lte, or } from "drizzle-orm";
import type { Database } from "../../db/index.js";
import { notificationOutbox as outbox, serviceRequests } from "../../db/schema/index.js";
import { requestReference } from "../../modules/requests/requests.service.js";
import type { RequestMailer } from "./outbox.types.js";
import { notificationCurrent } from "./notification-current.js";
import { requestEmailContent } from "./request-email-content.js";

export async function processRequestNotifications(
  db: Database,
  mail: RequestMailer,
  now = () => new Date(),
  sms?: RequestMailer,
) {
  const claimed = await db.transaction(async (tx) => {
    const time = now();
    const due = await tx
      .select()
      .from(outbox)
      .where(
        and(
          sms ? undefined : eq(outbox.channel, "email"),
          or(
            and(eq(outbox.status, "pending"), lte(outbox.nextAttemptAt, time)),
            and(eq(outbox.status, "processing"), lte(outbox.lockedUntil, time)),
          ),
        ),
      )
      .orderBy(asc(outbox.nextAttemptAt), asc(outbox.id))
      .limit(10)
      .for("update", { skipLocked: true });
    const jobs = [];
    for (const job of due) {
      if (job.attempts >= 5) {
        await tx
          .update(outbox)
          .set({ status: "failed", lockToken: null, lockedUntil: null, updatedAt: time })
          .where(eq(outbox.id, job.id));
        continue;
      }
      const lockToken = randomUUID();
      await tx
        .update(outbox)
        .set({
          status: "processing",
          attempts: job.attempts + 1,
          lockToken,
          lockedUntil: new Date(time.getTime() + 5 * 60_000),
          updatedAt: time,
        })
        .where(eq(outbox.id, job.id));
      jobs.push({ ...job, attempts: job.attempts + 1, lockToken });
    }
    return jobs;
  });
  let sent = 0;
  for (const job of claimed) {
    let success = false;
    let superseded = false;
    let failureCode = "DELIVERY_UNCONFIRMED";
    try {
      const [request] = await db
        .select({ number: serviceRequests.requestNumber })
        .from(serviceRequests)
        .where(eq(serviceRequests.id, job.requestId));
      if (!request) throw new Error("Request not available");
      if (!(await notificationCurrent(db, job))) superseded = true;
      else {
        const content = await requestEmailContent(db, job, now());
        if (content === null) superseded = true;
        else {
          const sender = job.channel === "sms" ? sms : mail;
          if (!sender) throw new Error("SMS_NOT_CONFIGURED");
          await sender.sendRequestNotification({
            id: job.id,
            requestId: job.requestId,
            kind: job.kind,
            recipientEmail: job.recipientEmail,
            reference: requestReference(request.number),
            ...content,
          });
          success = true;
        }
      }
    } catch (error) {
      if (
        error instanceof Error &&
        /^(SMS_[A-Z_]+|TWILIO_HTTP_\d{3}|TWILIO_CONNECTION_FAILED|SENDGRID_HTTP_\d{3}|SENDGRID_CONNECTION_FAILED)$/.test(
          error.message,
        )
      ) {
        failureCode = error.message;
      }
      console.error("Request notification delivery deferred", { jobId: job.id });
    }
    const time = now();
    const [finished] = await db
      .update(outbox)
      .set({
        status: superseded
          ? "superseded"
          : success
            ? "sent"
            : job.attempts >= 5
              ? "failed"
              : "pending",
        sentAt: success ? time : null,
        lastErrorCode: superseded ? "SUPERSEDED" : success ? null : failureCode,
        nextAttemptAt: new Date(time.getTime() + Math.min(60, 2 ** job.attempts) * 60_000),
        lockedUntil: null,
        lockToken: null,
        updatedAt: time,
      })
      .where(
        and(
          eq(outbox.id, job.id),
          eq(outbox.status, "processing"),
          eq(outbox.lockToken, job.lockToken),
        ),
      )
      .returning({ id: outbox.id });
    if (success && finished) sent++;
  }
  return { processed: claimed.length, sent };
}
