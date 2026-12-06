import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { notificationOutbox } from "../src/db/schema/index.js";
import { queryDatabase, tableRow } from "./query-db.helpers.js";
import { processRequestNotifications } from "../src/services/notifications/outbox.service.js";
import { now } from "./requests.helpers.js";

vi.mock("../src/services/notifications/notification-current.js", () => ({
  notificationCurrent: vi.fn().mockResolvedValue(true),
}));
vi.mock("../src/services/notifications/request-email-content.js", () => ({
  requestEmailContent: vi.fn().mockResolvedValue({ title: "New request" }),
}));

describe("independent email and SMS delivery", () => {
  it("acknowledges email while deferring a failed SMS independently", async () => {
    const base = {
      requestId: randomUUID(),
      kind: "staff_new_request",
      recipientEmail: "staff@av.test",
      status: "pending",
      attempts: 0,
      nextAttemptAt: now,
      createdAt: now,
      updatedAt: now,
    };
    const email = { ...base, id: randomUUID(), channel: "email" };
    const smsJob = { ...base, id: randomUUID(), channel: "sms" };
    const q = queryDatabase([
      {
        match: /from "notification_outbox".*for update skip locked/,
        rows: [tableRow(notificationOutbox, email), tableRow(notificationOutbox, smsJob)],
      },
      { match: /update "notification_outbox"/ },
      { match: /update "notification_outbox"/ },
      { match: /from "service_requests"/, rows: [["1"]] },
      { match: /update "notification_outbox".*returning/, rows: [[email.id]] },
      { match: /from "service_requests"/, rows: [["1"]] },
      { match: /update "notification_outbox".*returning/, rows: [[smsJob.id]] },
    ]);
    const mail = { sendRequestNotification: vi.fn().mockResolvedValue(undefined) };
    const sms = {
      sendRequestNotification: vi.fn().mockRejectedValue(new Error("TWILIO_HTTP_429")),
    };
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(await processRequestNotifications(q.db, mail, () => now, sms)).toEqual({
        processed: 2,
        sent: 1,
      });
      const acknowledgements = q.queries.filter((query) =>
        /update "notification_outbox".*returning/.test(query.text),
      );
      expect(acknowledgements[0].params).toContain("sent");
      expect(acknowledgements[1].params).toContain("pending");
      expect(acknowledgements[1].params).toContain("TWILIO_HTTP_429");
      expect(mail.sendRequestNotification).toHaveBeenCalledTimes(1);
      expect(sms.sendRequestNotification).toHaveBeenCalledTimes(1);
      expect(q.pending).toHaveLength(0);
    } finally {
      log.mockRestore();
    }
  });

  it("leaves SMS jobs unclaimed when sending is disabled", async () => {
    const q = queryDatabase([{ match: /from "notification_outbox".*for update skip locked/ }]);
    await processRequestNotifications(q.db, { sendRequestNotification: vi.fn() }, () => now);
    const select = q.queries.find((query) => query.text.includes('from "notification_outbox"'))!;
    expect(select.text).toContain('"channel" =');
    expect(select.params).toContain("email");
  });
});
