import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createAssignmentMutations } from "../src/modules/assignments/assignments.mutation.repository.js";
import { createAssignmentReads } from "../src/modules/assignments/assignments.read.repository.js";
import { requestProgress } from "../src/modules/assignments/assignment-mutation.helpers.js";
import {
  serviceRequests,
  serviceRequestEvents,
  serviceAssignments,
  serviceAppointments,
  serviceAssignmentItems,
} from "../src/db/schema/index.js";
import { assignmentFixture, lockSteps, eventRow } from "./assignments.helpers.js";
import { queryDatabase, tableRow } from "./query-db.helpers.js";
import { makePrincipal, now } from "./requests.helpers.js";

const hash = "a".repeat(64);
function parentSteps(f: ReturnType<typeof assignmentFixture>) {
  return [
    ...lockSteps(f),
    { match: /from "service_requests".*for update/, rows: [tableRow(serviceRequests, f.request)] },
    { match: /from "service_request_events"/, rows: [] },
  ];
}
function currentScope(f: ReturnType<typeof assignmentFixture>) {
  return {
    id: randomUUID(),
    requestId: f.request.id,
    assignmentId: f.group.id,
    requestItemId: f.itemIds[0],
    releasedAt: null,
    createdAt: now,
  };
}
describe("assignment transactions using production Drizzle queries", () => {
  it("atomically assigns several types, updates progress, and records event-backed email", async () => {
    const f = assignmentFixture();
    const q = queryDatabase([
      ...parentSteps(f),
      { match: /from "service_assignment_items".*for update/ },
      { match: /from "service_request_items".*for share/, rows: f.itemIds.map((id) => [id]) },
      { match: /from "service_assignments".*for update/ },
      { match: /insert into "service_assignments"/, rows: [tableRow(serviceAssignments, f.group)] },
      { match: /insert into "service_assignment_items"/ },
      { match: /from "service_request_items"/, rows: f.itemIds.map((id) => [id]) },
      { match: /from "service_assignment_items"/, rows: f.itemIds.map((id) => [id, f.group.id]) },
      { match: /from "service_appointments"/ },
      { match: /update "service_requests"/ },
      { match: /insert into "service_request_events"/, rows: [[randomUUID()]] },
      { match: /select "email" from "users"/, rows: [["customer@example.test"]] },
      { match: /insert into "notification_outbox"/ },
      { match: /select "id" from "users"/, rows: [[f.technician.id]] },
      { match: /insert into "user_notifications"/ },
    ]);
    await expect(
      createAssignmentMutations(q.db).mutate(
        f.principal,
        "assign",
        f.request.id,
        { ...f.input, requestItemIds: f.itemIds },
        hash,
        now,
      ),
    ).resolves.toEqual({ requestId: f.request.id, replayed: false });
    expect(q.pending).toHaveLength(0);
    expect(q.queries.find((q) => q.text.startsWith('update "service_requests"'))?.params).toContain(
      "assigned",
    );
    expect(
      q.queries.find((q) => q.text.startsWith('insert into "service_assignment_items"'))?.params,
    ).toEqual(expect.arrayContaining(f.itemIds));
    expect(
      q.queries.find((q) => q.text.startsWith('insert into "notification_outbox"'))?.params,
    ).toContain("technician_assignment");
    expect(q.queries.at(-1)?.text).toBe("commit");
  });
  it("replays a committed operation before rejecting an obsolete version", async () => {
    const f = assignmentFixture(),
      saved = eventRow(f, hash);
    const steps = parentSteps(f);
    steps.at(-1)!.rows = [tableRow(serviceRequestEvents, saved)];
    const q = queryDatabase(steps);
    await expect(
      createAssignmentMutations(q.db).mutate(
        f.principal,
        "assign",
        f.request.id,
        { ...f.input, expectedRequestVersion: 1 },
        hash,
        now,
      ),
    ).resolves.toEqual({ requestId: f.request.id, replayed: true });
    expect(q.queries.some((q) => /^(insert|update)/.test(q.text))).toBe(false);
  });
  it("rejects reuse of a saved operation key with different data", async () => {
    const f = assignmentFixture(),
      steps = parentSteps(f);
    steps.at(-1)!.rows = [tableRow(serviceRequestEvents, eventRow(f, "b".repeat(64)))];
    const q = queryDatabase(steps);
    await expect(
      createAssignmentMutations(q.db).mutate(
        f.principal,
        "assign",
        f.request.id,
        f.input,
        hash,
        now,
      ),
    ).rejects.toMatchObject({ code: "OPERATION_CONFLICT" });
    expect(q.queries.at(-1)?.text).toBe("rollback");
  });
  it("rejects stale parent versions before changing children", async () => {
    const f = assignmentFixture(),
      q = queryDatabase(parentSteps(f));
    await expect(
      createAssignmentMutations(q.db).mutate(
        f.principal,
        "assign",
        f.request.id,
        { ...f.input, expectedRequestVersion: 1 },
        hash,
        now,
      ),
    ).rejects.toMatchObject({ code: "SERVICE_CHANGED" });
    expect(q.queries.some((q) => /^(insert|update)/.test(q.text))).toBe(false);
  });
  it("rechecks verification under a row lock", async () => {
    const f = assignmentFixture(),
      q = queryDatabase([
        ...lockSteps(f, false),
        {
          match: /from "service_requests".*for update/,
          rows: [tableRow(serviceRequests, f.request)],
        },
        { match: /from "service_request_events"/ },
        { match: /from "service_assignment_items".*for update/ },
      ]);
    await expect(
      createAssignmentMutations(q.db).mutate(
        f.principal,
        "assign",
        f.request.id,
        f.input,
        hash,
        now,
      ),
    ).rejects.toMatchObject({ code: "TECHNICIAN_UNAVAILABLE" });
    expect(q.queries.some((q) => /^(insert|update)/.test(q.text))).toBe(false);
  });
  it("rechecks staff and technician locks and rejects past inspection dates without writes", async () => {
    const f = assignmentFixture(),
      q = queryDatabase([
        { match: /from "service_assignments"/, rows: [tableRow(serviceAssignments, f.group)] },
        ...parentSteps(f),
        {
          match: /from "service_assignments".*for update/,
          rows: [tableRow(serviceAssignments, f.group)],
        },
        {
          match: /from "service_assignment_items".*for update/,
          rows: [tableRow(serviceAssignmentItems, currentScope(f))],
        },
      ]);
    await expect(
      createAssignmentMutations(q.db).mutate(
        f.principal,
        "schedule",
        f.group.id,
        {
          operationKey: f.input.operationKey,
          expectedRequestVersion: 2,
          expectedVersion: 1,
          inspectionDate: "2026-11-02",
        },
        hash,
        now,
      ),
    ).rejects.toMatchObject({ code: "PAST_APPOINTMENT" });
    expect(q.queries.some((q) => /from "users".*order by.*for update/.test(q.text))).toBe(true);
    expect(q.queries.some((q) => /^(insert|update)/.test(q.text))).toBe(false);
    expect(q.queries.at(-1)?.text).toBe("rollback");
  });
  it("cancels a visit with audit and notification in the same transaction", async () => {
    const f = assignmentFixture(),
      q = queryDatabase([
        { match: /from "service_appointments"/, rows: [tableRow(serviceAppointments, f.visit)] },
        { match: /from "service_assignments"/, rows: [tableRow(serviceAssignments, f.group)] },
        ...parentSteps(f),
        {
          match: /from "service_assignments".*for update/,
          rows: [tableRow(serviceAssignments, f.group)],
        },
        {
          match: /from "service_appointments".*for update/,
          rows: [tableRow(serviceAppointments, f.visit)],
        },
        {
          match: /from "service_assignment_items".*for update/,
          rows: [tableRow(serviceAssignmentItems, currentScope(f))],
        },
        { match: /from "service_reports"/ },
        { match: /update "service_appointments"/ },
        { match: /from "service_request_items"/, rows: [[f.itemIds[0]]] },
        { match: /from "service_assignment_items"/, rows: [[f.itemIds[0], f.group.id]] },
        { match: /from "service_appointments"/ },
        { match: /update "service_requests"/ },
        { match: /insert into "service_request_events"/, rows: [[randomUUID()]] },
        { match: /from "users"/, rows: [["customer@example.test"]] },
        { match: /insert into "notification_outbox"/ },
        { match: /select "id" from "users"/, rows: [[f.technician.id], [f.request.customerId]] },
        { match: /insert into "user_notifications"/ },
      ]);
    await createAssignmentMutations(q.db).mutate(
      f.principal,
      "cancel",
      f.visit.id,
      { operationKey: f.input.operationKey, expectedRequestVersion: 2, expectedVersion: 1 },
      hash,
      now,
    );
    expect(q.pending).toHaveLength(0);
    expect(
      q.queries.find((q) => /insert into "service_request_events"/.test(q.text))?.params,
    ).toContain("appointment_cancelled");
    expect(q.queries.find((q) => /insert into "notification_outbox"/.test(q.text))?.params).toEqual(
      expect.arrayContaining(["technician_appointment", "customer_appointment"]),
    );
  });
  it.each(["schedule", "reschedule"] as const)(
    "saves %s with only an inspection date, audit, and both recipients",
    async (action) => {
      const f = assignmentFixture();
      const q = queryDatabase([
        ...(action === "reschedule"
          ? [
              {
                match: /from "service_appointments"/,
                rows: [tableRow(serviceAppointments, f.visit)],
              },
            ]
          : []),
        { match: /from "service_assignments"/, rows: [tableRow(serviceAssignments, f.group)] },
        ...parentSteps(f),
        {
          match: /from "service_assignments".*for update/,
          rows: [tableRow(serviceAssignments, f.group)],
        },
        ...(action === "reschedule"
          ? [
              {
                match: /from "service_appointments".*for update/,
                rows: [tableRow(serviceAppointments, f.visit)],
              },
            ]
          : []),
        {
          match: /from "service_assignment_items".*for update/,
          rows: [tableRow(serviceAssignmentItems, currentScope(f))],
        },
        ...(action === "reschedule" ? [{ match: /from "service_reports"/ }] : []),
        action === "schedule"
          ? { match: /insert into "service_appointments"/, rows: [[f.visit.id]] }
          : { match: /update "service_appointments"/ },
        { match: /from "service_request_items"/, rows: [[f.itemIds[0]]] },
        { match: /from "service_assignment_items"/, rows: [[f.itemIds[0], f.group.id]] },
        { match: /from "service_appointments"/, rows: [[f.group.id]] },
        { match: /update "service_requests"/ },
        { match: /insert into "service_request_events"/, rows: [[randomUUID()]] },
        { match: /from "users"/, rows: [["customer@example.test"]] },
        { match: /insert into "notification_outbox"/ },
        { match: /select "id" from "users"/, rows: [[f.technician.id], [f.request.customerId]] },
        { match: /insert into "user_notifications"/ },
      ]);
      await createAssignmentMutations(q.db).mutate(
        f.principal,
        action,
        action === "schedule" ? f.group.id : f.visit.id,
        {
          operationKey: f.input.operationKey,
          expectedRequestVersion: 2,
          expectedVersion: 1,
          inspectionDate: "2026-11-03",
        },
        hash,
        now,
      );
      expect(q.pending).toHaveLength(0);
      const event = q.queries.find((q) => /insert into "service_request_events"/.test(q.text))!;
      expect(event.params).toContain(
        action === "schedule" ? "appointment_scheduled" : "appointment_rescheduled",
      );
      const audit = event.params.find(
        (value) => typeof value === "string" && value.startsWith('{"'),
      ) as string;
      expect(JSON.parse(audit)).toMatchObject({
        inspectionDate: "2026-11-03",
      });
      if (action === "reschedule")
        expect(JSON.parse(audit)).toHaveProperty("previousDate", "2026-11-04");
      expect(q.queries.some((q) => /"starts_at" <|"ends_at" >/.test(q.text))).toBe(false);
      expect(q.queries.find((q) => /update "service_requests"/.test(q.text))?.params).toContain(
        "inspection_scheduled",
      );
    },
  );
  it.each([false, true])(
    "reassigns scope without losing history; ends source only when empty=%s",
    async (empty) => {
      const f = assignmentFixture(),
        replacement = makePrincipal("technician").user;
      const destination = { ...f.group, id: randomUUID(), technicianId: replacement.id };
      const sourceScopes = f.itemIds.map((requestItemId) => ({
        ...currentScope(f),
        id: randomUUID(),
        requestItemId,
      }));
      const selected = empty ? f.itemIds : [f.itemIds[0]];
      const q = queryDatabase([
        { match: /from "service_assignments"/, rows: [tableRow(serviceAssignments, f.group)] },
        ...lockSteps(f, true, [replacement]),
        {
          match: /from "service_requests".*for update/,
          rows: [tableRow(serviceRequests, f.request)],
        },
        { match: /from "service_request_events"/ },
        {
          match: /from "service_assignments".*for update/,
          rows: [tableRow(serviceAssignments, f.group)],
        },
        {
          match: /from "service_assignment_items".*for update/,
          rows: sourceScopes.map((s) => tableRow(serviceAssignmentItems, s)),
        },
        { match: /from "service_request_items".*for share/, rows: selected.map((id) => [id]) },
        { match: /from "service_assignments".*for update/ },
        {
          match: /insert into "service_assignments"/,
          rows: [tableRow(serviceAssignments, destination)],
        },
        { match: /update "service_assignment_items"/ },
        {
          match: /from "service_assignments".*for update/,
          rows: [tableRow(serviceAssignments, f.group)],
        },
        { match: /from "service_assignment_items"/, rows: empty ? [] : [[sourceScopes[1].id]] },
        { match: /update "service_assignments"/ },
        ...(empty ? [{ match: /update "service_appointments"/, rows: [[f.visit.id]] }] : []),
        { match: /insert into "service_assignment_items"/ },
        { match: /from "service_request_items"/, rows: f.itemIds.map((id) => [id]) },
        {
          match: /from "service_assignment_items"/,
          rows: f.itemIds.map((id, index) => [
            id,
            empty || index === 0 ? destination.id : f.group.id,
          ]),
        },
        { match: /from "service_appointments"/ },
        { match: /update "service_requests"/ },
        { match: /insert into "service_request_events"/, rows: [[randomUUID()]] },
        { match: /from "users"/, rows: [["customer@example.test"]] },
        { match: /insert into "notification_outbox"/ },
        { match: /select "id" from "users"/, rows: [[replacement.id]] },
        { match: /insert into "user_notifications"/ },
      ]);
      await createAssignmentMutations(q.db).mutate(
        f.principal,
        "reassign",
        f.group.id,
        { ...f.input, expectedVersion: 1, technicianId: replacement.id, requestItemIds: selected },
        hash,
        now,
      );
      expect(q.pending).toHaveLength(0);
      const release = q.queries.find((q) => /update "service_assignment_items"/.test(q.text))!;
      expect(release.text).toContain('"released_at" =');
      expect(release.params).toEqual(expect.arrayContaining(selected));
      expect(q.queries.some((q) => /^delete/.test(q.text))).toBe(false);
      const cancel = q.queries.find((q) => /update "service_appointments"/.test(q.text));
      expect(Boolean(cancel)).toBe(empty);
      if (cancel)
        expect(cancel.text).toContain('coalesce("service_appointments"."inspection_date"');
      expect(
        q.queries.find((q) => /insert into "notification_outbox"/.test(q.text))?.params,
      ).toEqual(expect.arrayContaining([replacement.email, f.technician.email]));
    },
  );
  it("rolls back assignment changes if the durable email job cannot be saved", async () => {
    const f = assignmentFixture(),
      q = queryDatabase([
        ...parentSteps(f),
        { match: /from "service_assignment_items".*for update/ },
        { match: /from "service_request_items".*for share/, rows: [[f.itemIds[0]]] },
        { match: /from "service_assignments".*for update/ },
        {
          match: /insert into "service_assignments"/,
          rows: [tableRow(serviceAssignments, f.group)],
        },
        { match: /insert into "service_assignment_items"/ },
        { match: /from "service_request_items"/, rows: f.itemIds.map((id) => [id]) },
        { match: /from "service_assignment_items"/, rows: [[f.itemIds[0], f.group.id]] },
        { match: /update "service_requests"/ },
        { match: /insert into "service_request_events"/, rows: [[randomUUID()]] },
        { match: /insert into "notification_outbox"/, error: new Error("Queue unavailable") },
      ]);
    await expect(
      createAssignmentMutations(q.db).mutate(
        f.principal,
        "assign",
        f.request.id,
        f.input,
        hash,
        now,
      ),
    ).rejects.toThrow();
    expect(q.queries.at(-1)?.text).toBe("rollback");
    expect(q.queries.some((q) => q.text === "commit")).toBe(false);
  });
  it.each([false, true])(
    "aggregates full service coverage with scheduled=%s",
    async (scheduled) => {
      const f = assignmentFixture(),
        q = queryDatabase([
          { match: /from "service_request_items"/, rows: f.itemIds.map((id) => [id]) },
          {
            match: /from "service_assignment_items"/,
            rows: f.itemIds.map((id) => [id, f.group.id]),
          },
          { match: /from "service_appointments"/, rows: scheduled ? [[f.group.id]] : [] },
        ]);
      await expect(q.db.transaction((tx) => requestProgress(tx, f.request.id))).resolves.toBe(
        scheduled ? "inspection_scheduled" : "assigned",
      );
    },
  );
  it("keeps partial service coverage under review", async () => {
    const f = assignmentFixture(),
      q = queryDatabase([
        { match: /from "service_request_items"/, rows: f.itemIds.map((id) => [id]) },
        { match: /from "service_assignment_items"/, rows: [[f.itemIds[0], f.group.id]] },
      ]);
    await expect(q.db.transaction((tx) => requestProgress(tx, f.request.id))).resolves.toBe(
      "under_review",
    );
  });
  it("scopes technician appointments in SQL and never selects email or address", async () => {
    const principal = { ...makePrincipal("technician"), technicianStatus: "verified" as const },
      q = queryDatabase([{ match: /from "service_appointments"/ }]);
    await createAssignmentReads(q.db).appointments(principal, {
      from: "2026-11-03",
      to: "2026-11-03",
      page: 1,
      limit: 20,
    });
    const { text, params } = q.queries[0];
    expect(text).toContain("exists (select 1");
    expect(text).toContain('"technician_profiles"');
    expect(text).toContain('"released_at" is null');
    expect(params).toContain(principal.user.id);
    expect(text).not.toContain('"email"');
    expect(text).not.toContain('"street_address"');
    expect(params).toContain("closed");
  });
  it("returns assigned service names inside customer-owned appointment reads without broadening technician scope", async () => {
    const principal = makePrincipal("customer"),
      f = assignmentFixture();
    const q = queryDatabase([
      {
        match: /from "service_appointments"/,
        rows: [
          [
            f.visit.id,
            f.group.id,
            "active",
            f.request.id,
            "123",
            "San Antonio",
            "Alex Technician",
            "2026-11-07",
            "scheduled",
            1,
            2,
            "assigned",
            false,
            ["Plumbing", "Electrical"],
          ],
        ],
      },
    ]);
    const result = await createAssignmentReads(q.db).appointments(principal, {
      from: "2026-11-01",
      to: "2026-11-30",
      page: 1,
      limit: 50,
    });
    expect(result.appointments[0]).toMatchObject({
      technicianName: "Alex Technician",
      services: ["Plumbing", "Electrical"],
    });
    expect(q.queries[0].params).toContain(principal.user.id);
    expect(q.queries[0].text).toContain(
      '"service_assignment_items"."assignment_id" = "service_assignments"."id"',
    );
    expect(q.queries[0].text).toContain('"service_assignment_items"."released_at" is null');
    expect(q.queries[0].text).not.toContain('"email"');
    expect(q.pending).toHaveLength(0);
  });
  it("excludes closed requests from technician workload and upcoming visit counts", async () => {
    const q = queryDatabase([{ match: /from "users"/ }]);
    await createAssignmentReads(q.db).directory(
      { search: "", page: 1, limit: 20, eligibleOnly: true },
      now,
    );
    expect(q.queries[0].text.match(/"service_requests"\."status" <> 'closed'/g)).toHaveLength(2);
  });
});
