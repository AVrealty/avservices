import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { processRequestNotifications } from "../src/services/notifications/outbox.service.js";
import { notificationOutbox, serviceRequestEvents } from "../src/db/schema/index.js";
import { assignmentFixture, eventRow } from "./assignments.helpers.js";
import { queryDatabase, tableRow } from "./query-db.helpers.js";
import { now } from "./requests.helpers.js";

function job(attempts = 0) {
  return {
    id: randomUUID(),
    requestId: randomUUID(),
    kind: "customer_receipt",
    recipientEmail: "customer@example.test",
    status: "pending",
    attempts,
    nextAttemptAt: now,
    lockedUntil: null,
    lockToken: null,
    sentAt: null,
    lastErrorCode: null,
    createdAt: now,
    updatedAt: now,
  };
}
describe("durable request notification worker", () => {
  it("supersedes an old appointment email after a newer appointment event", async () => {
    const fixture = assignmentFixture(),
      event = eventRow(fixture, "a".repeat(64), {
        appointmentId: fixture.visit.id,
        eventType: "appointment_scheduled",
      });
    const row = {
      ...job(),
      requestId: fixture.request.id,
      kind: "customer_appointment",
      eventId: event.id,
    };
    const capture = queryDatabase([
      {
        match: /from "notification_outbox".*for update skip locked/,
        rows: [tableRow(notificationOutbox, row)],
      },
      { match: /update "notification_outbox"/ },
      { match: /from "service_requests"/, rows: [["123"]] },
      { match: /from "service_request_events"/, rows: [tableRow(serviceRequestEvents, event)] },
      { match: /from "service_request_events".*order by/, rows: [[randomUUID()]] },
      { match: /update "notification_outbox".*returning/, rows: [[row.id]] },
    ]);
    const mail = { sendRequestNotification: vi.fn() };
    expect(await processRequestNotifications(capture.db, mail, () => now)).toEqual({
      processed: 1,
      sent: 0,
    });
    expect(mail.sendRequestNotification).not.toHaveBeenCalled();
    expect(capture.pending).toHaveLength(0);
    expect(capture.queries.at(-1)?.params).toContain("superseded");
    expect(capture.queries.at(-1)?.text).toContain('"lock_token" =');
  });
  it("does not send a scheduled visit email after its assignment ends", async () => {
    const fixture = assignmentFixture(),
      event = eventRow(fixture, "a".repeat(64), {
        appointmentId: fixture.visit.id,
        eventType: "appointment_scheduled",
      });
    const row = {
      ...job(),
      requestId: fixture.request.id,
      kind: "technician_appointment",
      eventId: event.id,
    };
    const capture = queryDatabase([
      { match: /from "notification_outbox"/, rows: [tableRow(notificationOutbox, row)] },
      { match: /update "notification_outbox"/ },
      { match: /from "service_requests"/, rows: [["123"]] },
      { match: /from "service_request_events"/, rows: [tableRow(serviceRequestEvents, event)] },
      { match: /from "service_request_events".*order by/, rows: [[event.id]] },
      { match: /from "service_appointments"/, rows: [["cancelled", "ended"]] },
      { match: /update "notification_outbox".*returning/, rows: [[row.id]] },
    ]);
    const mail = { sendRequestNotification: vi.fn() };
    await processRequestNotifications(capture.db, mail, () => now);
    expect(mail.sendRequestNotification).not.toHaveBeenCalled();
    expect(capture.queries.at(-1)?.params).toContain("SUPERSEDED");
  });
  it("claims with skip-locked, commits before SMTP, and acknowledges only the current lease", async () => {
    const row = job(),
      capture = queryDatabase([
        {
          match: /from "notification_outbox".*for update skip locked/,
          rows: [tableRow(notificationOutbox, row)],
        },
        { match: /update "notification_outbox"/ },
        { match: /from "service_requests"/, rows: [["123"]] },
        { match: /update "notification_outbox".*returning/, rows: [[row.id]] },
      ]);
    const mail = {
      sendRequestNotification: vi.fn(async () => {
        expect(capture.queries.some((query) => query.text === "commit")).toBe(true);
      }),
    };
    expect(await processRequestNotifications(capture.db, mail, () => now)).toEqual({
      processed: 1,
      sent: 1,
    });
    expect(mail.sendRequestNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        id: row.id,
        reference: "AV-000123",
        recipientEmail: row.recipientEmail,
      }),
    );
    const ack = capture.queries.at(-1)!;
    expect(ack.text).toContain('"notification_outbox"."lock_token" =');
    expect(ack.params).toContain("sent");
  });
  it("retries SMTP failures and marks exhausted jobs failed without losing the committed request", async () => {
    const row = job(4),
      capture = queryDatabase([
        { match: /from "notification_outbox"/, rows: [tableRow(notificationOutbox, row)] },
        { match: /update "notification_outbox"/ },
        { match: /from "service_requests"/, rows: [["1"]] },
        { match: /update "notification_outbox".*returning/, rows: [[row.id]] },
      ]);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await processRequestNotifications(
      capture.db,
      { sendRequestNotification: vi.fn().mockRejectedValue(new Error("SMTP down")) },
      () => now,
    );
    expect(result).toEqual({ processed: 1, sent: 0 });
    expect(capture.queries.at(-1)!.params).toContain("failed");
    expect(capture.queries.at(-1)!.params).toContain("DELIVERY_UNCONFIRMED");
    expect(
      capture.queries.some((query) => /^delete|update "service_requests"/.test(query.text)),
    ).toBe(false);
    log.mockRestore();
  });
  it("does not resend jobs already at the attempt ceiling after lease expiry", async () => {
    const capture = queryDatabase([
      {
        match: /from "notification_outbox"/,
        rows: [
          tableRow(notificationOutbox, {
            ...job(5),
            status: "processing",
            lockedUntil: now,
            lockToken: randomUUID(),
          }),
        ],
      },
      { match: /update "notification_outbox"/ },
    ]);
    const mail = { sendRequestNotification: vi.fn() };
    expect(await processRequestNotifications(capture.db, mail, () => now)).toEqual({
      processed: 0,
      sent: 0,
    });
    expect(mail.sendRequestNotification).not.toHaveBeenCalled();
    expect(capture.queries.find((query) => query.text.startsWith("update"))!.params).toContain(
      "failed",
    );
  });
});
