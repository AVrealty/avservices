import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import * as schema from "../src/db/schema/index.js";
import { createWorkMutations } from "../src/modules/work/work.mutation.repository.js";
import { workCommand } from "../src/modules/work/work.validation.js";
import { actorSteps, completionFixture, snapshotSteps } from "./work.helpers.js";
import { queryDatabase, tableRow } from "./query-db.helpers.js";
import { now } from "./requests.helpers.js";
import { requestEmailContent } from "../src/services/notifications/request-email-content.js";
import { operationalContent } from "../src/services/notifications/operational-content.js";
import { assignmentFixture, eventRow } from "./assignments.helpers.js";

describe("notification workflow commands", () => {
  it("queues staff cash-report email without recording payment or closing the request", async () => {
    const f = completionFixture(true);
    const q = queryDatabase([
      ...actorSteps(f.customer),
      {
        match: /from "service_requests".*for update/,
        rows: [tableRow(schema.serviceRequests, f.request)],
      },
      { match: /from "service_request_events"/ },
      ...snapshotSteps(f.snapshot),
      { match: /from "service_payments"/ },
      { match: /update "service_requests"/ },
      { match: /insert into "service_request_events"/, rows: [[randomUUID()]] },
      {
        match: /select "id", "role", "email" from "users"/,
        rows: [[f.principal.user.id, "staff", f.principal.user.email]],
      },
      { match: /insert into "notification_outbox"/ },
      { match: /select "id" from "users"/ },
    ]);
    await createWorkMutations(q.db).mutate(
      f.customer,
      f.request.id,
      workCommand.parse({
        action: "cash_report",
        operationKey: randomUUID(),
        expectedRequestVersion: f.request.version,
        receivedBy: "Alex Technician",
        note: "Paid at the property",
      }),
      "a".repeat(64),
      now,
    );
    expect(q.pending).toHaveLength(0);
    expect(
      q.queries.some((query) => /(?:insert into|update) "service_payments"/.test(query.text)),
    ).toBe(false);
    expect(
      q.queries.find((query) => /update "service_requests"/.test(query.text))?.params,
    ).toContain("ready_to_close");
    const jobs = q.queries.find((query) => /insert into "notification_outbox"/.test(query.text))!;
    expect(jobs.params).toContain("staff_cash_reported");
    expect(jobs.params).not.toContain("sms");
  });

  it("rejects a customer attempting to send a staff service update", async () => {
    const f = completionFixture(true);
    const q = queryDatabase([
      ...actorSteps(f.customer),
      {
        match: /from "service_requests".*for update/,
        rows: [tableRow(schema.serviceRequests, f.request)],
      },
      { match: /from "service_request_events"/ },
    ]);
    await expect(
      createWorkMutations(q.db).mutate(
        f.customer,
        f.request.id,
        workCommand.parse({
          action: "service_update",
          operationKey: randomUUID(),
          expectedRequestVersion: f.request.version,
          message: "Unauthorized update",
        }),
        "b".repeat(64),
        now,
      ),
    ).rejects.toMatchObject({ status: 403 });
    expect(q.queries.some((query) => /insert into/.test(query.text))).toBe(false);
  });

  it("renders only the explicit public update, without internal notes", async () => {
    const f = completionFixture(true);
    const event = {
      id: randomUUID(),
      requestId: f.request.id,
      eventType: "customer_service_updated",
      details: {
        publicMessage: "The replacement part arrives Friday.",
        note: "PRIVATE STAFF NOTE",
      },
    };
    const job = {
      kind: "customer_service_update",
      requestId: f.request.id,
      eventId: event.id,
      recipientEmail: f.customer.user.email,
      channel: "email",
    } as typeof schema.notificationOutbox.$inferSelect;
    const q = queryDatabase([
      {
        match: /from "service_request_events"/,
        rows: [tableRow(schema.serviceRequestEvents, event)],
      },
      { match: /from "service_requests"/, rows: [tableRow(schema.serviceRequests, f.request)] },
      { match: /from "users"/, rows: [tableRow(schema.users, f.customer.user)] },
    ]);
    const content = await requestEmailContent(q.db, job, now);
    expect(content?.description).toBe("The replacement part arrives Friday.");
    expect(JSON.stringify(content)).not.toContain("PRIVATE STAFF NOTE");
  });

  it("includes customer phone and email in the assigned technician's message", async () => {
    const f = assignmentFixture();
    const customer = {
      id: f.request.customerId,
      role: "customer",
      fullName: "Customer Name",
      email: "customer@av.test",
      phone: "+12025550123",
      accountStatus: "active",
    };
    const technician = { ...f.technician, accountStatus: "active" };
    const event = eventRow(f, "a".repeat(64), { assignmentId: f.group.id });
    const job = {
      kind: "technician_assignment",
      requestId: f.request.id,
      eventId: event.id,
      recipientEmail: technician.email,
      channel: "sms",
    } as typeof schema.notificationOutbox.$inferSelect;
    const q = queryDatabase([
      { match: /from "service_requests"/, rows: [tableRow(schema.serviceRequests, f.request)] },
      { match: /from "users"/, rows: [tableRow(schema.users, technician)] },
      { match: /from "users"/, rows: [tableRow(schema.users, customer)] },
      {
        match: /from "service_request_events"/,
        rows: [tableRow(schema.serviceRequestEvents, event)],
      },
      { match: /from "service_assignments"/, rows: [tableRow(schema.serviceAssignments, f.group)] },
      { match: /from "service_assignment_items"/, rows: [["Appliance Repair"]] },
      { match: /from "users"/, rows: [tableRow(schema.users, technician)] },
    ]);
    const content = await operationalContent(q.db, job);
    expect(content?.facts).toEqual(
      expect.arrayContaining([
        { label: "Phone", value: "+12025550123" },
        { label: "Email", value: "customer@av.test" },
      ]),
    );
    expect(q.pending).toHaveLength(0);
  });
});
