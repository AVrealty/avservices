import { and, eq, inArray, or } from "drizzle-orm";
import type { RequestTransaction } from "../../modules/requests/requests.policy.js";
import { notificationOutbox, users } from "../../db/schema/index.js";
import { notificationJobs } from "./notification-jobs.js";

type Kind = typeof notificationOutbox.$inferInsert.kind;

export async function queueWorkflowEmails(
  tx: RequestTransaction,
  input: {
    requestId: string;
    eventId: string;
    customerId: string;
    customerKind?: Kind;
    staffKind?: Kind;
    technicianKind?: Kind;
    technicianIds?: string[];
  },
  now: Date,
) {
  const technicianIds = input.technicianIds ?? [];
  const recipients = await tx
    .select({ id: users.id, role: users.role, email: users.email })
    .from(users)
    .where(
      and(
        eq(users.accountStatus, "active"),
        or(
          input.customerKind ? eq(users.id, input.customerId) : undefined,
          input.staffKind ? eq(users.role, "staff") : undefined,
          input.technicianKind && technicianIds.length
            ? inArray(users.id, technicianIds)
            : undefined,
        ),
      ),
    );
  const jobs = recipients.flatMap((recipient) => {
    const kind =
      recipient.id === input.customerId
        ? input.customerKind
        : recipient.role === "staff"
          ? input.staffKind
          : recipient.role === "technician" && technicianIds.includes(recipient.id)
            ? input.technicianKind
            : undefined;
    return kind
      ? [
          {
            kind,
            recipientEmail: recipient.email,
            requestId: input.requestId,
            eventId: input.eventId,
            createdAt: now,
            updatedAt: now,
          },
        ]
      : [];
  });
  if (jobs.length)
    await tx.insert(notificationOutbox).values(notificationJobs(jobs)).onConflictDoNothing();
}

// Date-only visits have no promised arrival time. Remind at 9 AM Central the day before.
export function visitReminderAt(date: string): Date {
  const previous = new Date(`${date}T12:00:00Z`);
  previous.setUTCDate(previous.getUTCDate() - 1);
  const day = previous.toISOString().slice(0, 10);
  const probe = new Date(`${day}T15:00:00Z`);
  const hour = Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Chicago",
      hour: "2-digit",
      hourCycle: "h23",
    }).format(probe),
  );
  probe.setUTCHours(probe.getUTCHours() + 9 - hour);
  return probe;
}
