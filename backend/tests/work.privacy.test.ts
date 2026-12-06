import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import * as schema from "../src/db/schema/index.js";
import { createWorkReads } from "../src/modules/work/work.read.repository.js";
import { createWorkMessages } from "../src/modules/work/work.messages.repository.js";
import { createNotificationsRepository } from "../src/modules/notifications/notifications.repository.js";
import { queryDatabase, tableRow } from "./query-db.helpers.js";
import { actorSteps, snapshotSteps, workFixture } from "./work.helpers.js";
import { makePrincipal, now } from "./requests.helpers.js";

describe("private workflow data", () => {
  it("includes service names in customer estimate rows while excluding drafts and unrelated requests", async () => {
    const f = workFixture();
    const q = queryDatabase([
      {
        match: /from "service_estimates"/,
        rows: [
          [
            f.estimate.id,
            f.request.id,
            "123",
            1,
            "sent",
            25000,
            "USD",
            now.toISOString(),
            now.toISOString(),
            ["Electrical", "HVAC"],
          ],
        ],
      },
    ]);
    const result = await createWorkReads(q.db).estimates(f.customer, 1, 20);
    expect(result.estimates[0]).toMatchObject({
      id: f.estimate.id,
      reference: "AV-000123",
      services: ["Electrical", "HVAC"],
      totalCents: 25000,
    });
    expect(q.queries[0].params).toContain(f.customer.user.id);
    expect(q.queries[0].params).toContain("draft");
    expect(q.queries[0].text).toContain('"service_requests"."customer_id" =');
    expect(q.queries[0].text).toContain(
      '"service_request_items"."request_id" = "service_requests"."id"',
    );
    expect(q.queries[0].text).not.toContain("inspection_hash");
  });
  it("returns customer estimates without internal reports, drafts or private messages", async () => {
    const f = workFixture();
    f.snapshot.published = f.estimate;
    const q = queryDatabase([
      { match: /from "service_requests"/, rows: [[f.request.id, f.request.status, 2]] },
      ...snapshotSteps(f.snapshot),
      { match: /from "service_estimates"/, rows: [tableRow(schema.serviceEstimates, f.estimate)] },
      { match: /from "service_estimate_items"/ },
      { match: /from "service_estimate_parts"/ },
      { match: /from "service_request_items"/ },
      { match: /from "service_appointments"/ },
    ]);
    const result = await createWorkReads(q.db).detail(f.customer, f.request.id);
    expect(result?.reports).toEqual([]);
    expect(result?.estimates[0].id).toBe(f.estimate.id);
    expect(JSON.stringify(result)).not.toContain(f.report.findings);
    const visibleEstimates = q.queries
      .filter((row) => /from "service_estimates"/.test(row.text))
      .at(-1)!;
    expect(visibleEstimates.text).toContain('"status" <>');
    expect(visibleEstimates.params).toContain("draft");
    expect(q.queries[0].params).toContain(f.customer.user.id);
    expect(q.pending).toHaveLength(0);
  });
  it("limits technicians to their report history and approved repair scope without prices", async () => {
    const f = workFixture();
    f.snapshot.published = f.estimate;
    const q = queryDatabase([
      { match: /from "service_requests"/, rows: [[f.request.id, f.request.status, 2]] },
      ...snapshotSteps(f.snapshot),
      {
        match: /from "service_reports"/,
        rows: [[...tableRow(schema.serviceReports, f.report), "Technician"]],
      },
      { match: /from "service_report_items"/ },
      { match: /from "service_report_attachments"/ },
      { match: /from "service_estimates"/, rows: [tableRow(schema.serviceEstimates, f.estimate)] },
      { match: /from "service_estimate_parts"/ },
      { match: /from "service_request_items"/ },
      { match: /from "service_appointments"/ },
    ]);
    const result = await createWorkReads(q.db).detail(f.technician, f.request.id);
    expect(result?.estimates[0]).not.toHaveProperty("totalCents");
    expect(result?.estimates[0]).not.toHaveProperty("items");
    expect(result?.estimates[0]).not.toHaveProperty("decisionNote");
    expect(result?.estimates[0].scope).toBe(f.estimate.scope);
    expect(q.queries.some((row) => /from "service_estimate_items"/.test(row.text))).toBe(false);
    const reports = q.queries.find(
      (row) =>
        /inner join "users".*where/.test(row.text) && row.text.includes('from "service_reports"'),
    )!;
    expect(reports.params).toContain(f.technician.user.id);
    expect(reports.params).toContain(f.group.id);
    expect(q.pending).toHaveLength(0);
  });
  it("returns no work when current assignment access has been removed", async () => {
    const f = workFixture(),
      q = queryDatabase([{ match: /from "service_requests"/ }]);
    await expect(createWorkReads(q.db).detail(f.technician, f.request.id)).resolves.toBeNull();
    expect(q.queries[0].text).toContain('"released_at" is null');
    expect(q.queries[0].text).toContain("'verified'");
    expect(q.queries).toHaveLength(1);
  });
  it.each(["customer", "admin"] as const)(
    "does not let %s send internal messages",
    async (role) => {
      const q = queryDatabase(),
        principal = makePrincipal(role);
      await expect(
        createWorkMessages(q.db).sendMessage(
          principal,
          randomUUID(),
          { body: "Private", operationKey: randomUUID() },
          "a".repeat(64),
          now,
        ),
      ).rejects.toMatchObject({ status: 403 });
      expect(q.queries).toHaveLength(0);
    },
  );
  it("does not let a technician open another technician's conversation", async () => {
    const f = workFixture(),
      q = queryDatabase([{ match: /from "service_assignments"/ }]);
    await expect(
      createWorkMessages(q.db).messages(f.technician, randomUUID(), 1, 20),
    ).rejects.toMatchObject({ status: 404 });
    expect(q.queries[0].params).toContain(f.technician.user.id);
    expect(q.queries[0].params).toContain("active");
  });
  it("saves messages with deduplicated operation keys and recipient notices in one transaction", async () => {
    const f = workFixture();
    const q = queryDatabase([
      { match: /from "service_assignments"/, rows: [tableRow(schema.serviceAssignments, f.group)] },
      ...actorSteps(f.technician),
      {
        match: /from "service_requests"[\s\S]*for update/,
        rows: [tableRow(schema.serviceRequests, f.request)],
      },
      {
        match: /from "service_assignments".*for update/,
        rows: [tableRow(schema.serviceAssignments, f.group)],
      },
      {
        match: /from "service_assignment_items".*for update/,
        rows: f.snapshot.items.map((row) => tableRow(schema.serviceAssignmentItems, row)),
      },
      { match: /from "assignment_messages"/ },
      { match: /insert into "assignment_messages"/, rows: [[randomUUID()]] },
      { match: /select "id" from "users"/, rows: [[f.principal.user.id]] },
      { match: /insert into "user_notifications"/ },
    ]);
    await expect(
      createWorkMessages(q.db).sendMessage(
        f.technician,
        f.group.id,
        { body: "Please confirm the compressor specification.", operationKey: randomUUID() },
        "c".repeat(64),
        now,
      ),
    ).resolves.toEqual({ replayed: false });
    expect(q.queries.at(-1)?.text).toBe("commit");
    expect(q.queries.some((row) => /update "service_requests"/.test(row.text))).toBe(false);
    expect(q.pending).toHaveLength(0);
  });
  it("refuses messages on a closed request", async () => {
    const f = workFixture();
    const q = queryDatabase([
      { match: /from "service_assignments"/, rows: [tableRow(schema.serviceAssignments, f.group)] },
      ...actorSteps(f.principal),
      {
        match: /from "service_requests".*for update/,
        rows: [tableRow(schema.serviceRequests, { ...f.request, status: "closed" })],
      },
      {
        match: /from "service_assignments".*for update/,
        rows: [tableRow(schema.serviceAssignments, f.group)],
      },
      {
        match: /from "service_assignment_items".*for update/,
        rows: f.snapshot.items.map((row) => tableRow(schema.serviceAssignmentItems, row)),
      },
      { match: /from "assignment_messages"/ },
    ]);
    await expect(
      createWorkMessages(q.db).sendMessage(
        f.principal,
        f.group.id,
        { body: "Hello", operationKey: randomUUID() },
        "c".repeat(64),
        now,
      ),
    ).rejects.toMatchObject({ code: "REQUEST_CLOSED" });
    expect(q.queries.at(-1)?.text).toBe("rollback");
  });
});

describe("website notification isolation", () => {
  it.each(["customer", "staff", "admin", "technician"] as const)(
    "scopes %s notifications and read operations to their user ID",
    async (role) => {
      const principal = makePrincipal(role),
        id = randomUUID(),
        requestId = randomUUID();
      principal.technicianStatus = "verified";
      const q = queryDatabase([
        { match: /from "user_notifications"/, rows: [[1]] },
        {
          match: /from "user_notifications"/,
          rows: [
            [id, requestId, "Service updated", "An update is ready.", null, now.toISOString()],
          ],
        },
        { match: /update "user_notifications"/, rows: [[id]] },
      ]);
      const repo = createNotificationsRepository(q.db),
        inbox = await repo.list(principal, 1, 20, now);
      expect(inbox.unread).toBe(1);
      expect(inbox.userId).toBe(principal.user.id);
      expect(inbox.notifications[0].href).toBe(
        `/${role}/${role === "technician" ? "jobs" : "requests"}/${requestId}`,
      );
      await repo.read(principal, id, now);
      expect(q.queries.every((row) => row.params.includes(principal.user.id))).toBe(true);
      if (role === "technician") expect(q.queries[0].text).toContain('"released_at" is null');
      expect(q.pending).toHaveLength(0);
    },
  );
  it("returns an empty authorized inbox to an unverified technician", async () => {
    const principal = makePrincipal("technician"),
      q = queryDatabase([
        { match: /from "user_notifications"/, rows: [[0]] },
        { match: /from "user_notifications"/ },
      ]);
    const result = await createNotificationsRepository(q.db).list(principal, 1, 20, now);
    expect(result.notifications).toEqual([]);
    expect(q.queries[0].text).toContain("'verified'");
  });
  it("does not mark notifications belonging to another account", async () => {
    const principal = makePrincipal("admin"),
      q = queryDatabase([{ match: /update "user_notifications"/ }]);
    await expect(
      createNotificationsRepository(q.db).read(principal, randomUUID(), now),
    ).rejects.toMatchObject({ status: 404 });
    expect(q.queries[0].params).toContain(principal.user.id);
  });
  it("marks only notifications at or before the displayed cutoff and rejects future cutoffs", async () => {
    const principal = makePrincipal(),
      q = queryDatabase([{ match: /update "user_notifications"/ }]),
      repo = createNotificationsRepository(q.db);
    await repo.readAll(principal, now, now);
    expect(q.queries[0].text).toContain('"created_at" <=');
    expect(q.queries[0].text).toContain('"read_at" is null');
    await expect(
      repo.readAll(principal, new Date(now.getTime() + 1000), now),
    ).rejects.toMatchObject({ status: 400 });
    expect(q.queries).toHaveLength(1);
  });
});
