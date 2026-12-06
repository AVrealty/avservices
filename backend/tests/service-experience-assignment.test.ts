import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createAssignmentMutations } from "../src/modules/assignments/assignments.mutation.repository.js";
import {
  serviceRequests,
  serviceAssignments,
  serviceAssignmentItems,
  serviceAppointments,
} from "../src/db/schema/index.js";
import { assignmentFixture, lockSteps } from "./assignments.helpers.js";
import { queryDatabase, tableRow } from "./query-db.helpers.js";
import { now } from "./requests.helpers.js";

describe("assignments after direct-quote approval", () => {
  it("schedules a follow-up visit for inspected or started work without resetting approval", async () => {
    const f = assignmentFixture(),
      scope = {
        id: randomUUID(),
        requestId: f.request.id,
        assignmentId: f.group.id,
        requestItemId: f.itemIds[0],
        releasedAt: null,
        createdAt: now,
      };
    const q = queryDatabase([
      { match: /from "service_assignments"/, rows: [tableRow(serviceAssignments, f.group)] },
      ...lockSteps(f),
      {
        match: /from "service_requests".*for update/,
        rows: [tableRow(serviceRequests, { ...f.request, status: "completion_issue_reported" })],
      },
      { match: /from "service_request_events"/ },
      {
        match: /from "service_assignments".*for update/,
        rows: [tableRow(serviceAssignments, f.group)],
      },
      {
        match: /from "service_assignment_items".*for update/,
        rows: [tableRow(serviceAssignmentItems, scope)],
      },
      { match: /insert into "service_appointments"/, rows: [[f.visit.id]] },
      { match: /update "service_requests"/ },
      { match: /insert into "service_request_events"/, rows: [[randomUUID()]] },
      { match: /from "users"/, rows: [["customer@example.test"]] },
      { match: /insert into "notification_outbox"/ },
      { match: /insert into "notification_outbox".*on conflict do nothing/ },
      { match: /select "id" from "users"/ },
    ]);
    await createAssignmentMutations(q.db).mutate(
      f.principal,
      "schedule",
      f.group.id,
      {
        operationKey: randomUUID(),
        expectedRequestVersion: f.request.version,
        expectedVersion: 1,
        inspectionDate: "2026-11-04",
      },
      "e".repeat(64),
      now,
    );
    expect(q.pending).toHaveLength(0);
    expect(q.queries.find((row) => /update "service_requests"/.test(row.text))?.params).toContain(
      "completion_issue_reported",
    );
  });
  it("preserves a reported visit's history instead of changing its original date", async () => {
    const f = assignmentFixture(),
      scope = {
        id: randomUUID(),
        requestId: f.request.id,
        assignmentId: f.group.id,
        requestItemId: f.itemIds[0],
        releasedAt: null,
        createdAt: now,
      };
    const q = queryDatabase([
      { match: /from "service_appointments"/, rows: [tableRow(serviceAppointments, f.visit)] },
      { match: /from "service_assignments"/, rows: [tableRow(serviceAssignments, f.group)] },
      ...lockSteps(f),
      {
        match: /from "service_requests".*for update/,
        rows: [tableRow(serviceRequests, { ...f.request, status: "ready_for_repair" })],
      },
      { match: /from "service_request_events"/ },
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
        rows: [tableRow(serviceAssignmentItems, scope)],
      },
      { match: /from "service_reports"/, rows: [[randomUUID()]] },
    ]);
    await expect(
      createAssignmentMutations(q.db).mutate(
        f.principal,
        "reschedule",
        f.visit.id,
        {
          operationKey: randomUUID(),
          expectedRequestVersion: f.request.version,
          expectedVersion: 1,
          inspectionDate: "2026-11-04",
        },
        "e".repeat(64),
        now,
      ),
    ).rejects.toMatchObject({ code: "VISIT_HAS_REPORT" });
    expect(q.queries.at(-1)?.text).toBe("rollback");
    expect(q.queries.some((row) => /update "service_appointments"/.test(row.text))).toBe(false);
  });
  it("assigns a technician after approval without resetting approval or work readiness", async () => {
    const f = assignmentFixture();
    const q = queryDatabase([
      ...lockSteps(f),
      {
        match: /from "service_requests".*for update/,
        rows: [tableRow(serviceRequests, { ...f.request, status: "ready_for_repair" })],
      },
      { match: /from "service_request_events"/ },
      { match: /from "service_assignment_items".*for update/ },
      {
        match: /from "service_request_items".*for share/,
        rows: f.itemIds.map((id) => [id, false, null]),
      },
      { match: /from "service_request_items".*for share/, rows: f.itemIds.map((id) => [id]) },
      { match: /from "service_assignments".*for update/ },
      { match: /insert into "service_assignments"/, rows: [tableRow(serviceAssignments, f.group)] },
      { match: /insert into "service_assignment_items"/ },
      { match: /update "service_requests"/ },
      { match: /insert into "service_request_events"/, rows: [[randomUUID()]] },
      { match: /select "email" from "users"/, rows: [["customer@example.test"]] },
      { match: /insert into "notification_outbox"/ },
      { match: /select "id" from "users"/ },
    ]);
    await createAssignmentMutations(q.db).mutate(
      f.principal,
      "assign",
      f.request.id,
      { ...f.input, requestItemIds: f.itemIds },
      "e".repeat(64),
      now,
    );
    expect(q.pending).toHaveLength(0);
    expect(q.queries.at(-1)?.text).toBe("commit");
    expect(q.queries.find((row) => /update "service_requests"/.test(row.text))?.params).toContain(
      "ready_for_repair",
    );
  });
  it.each(["inspected", "started"])(
    "blocks changing %s service ownership after approval",
    async (condition) => {
      const f = assignmentFixture();
      const q = queryDatabase([
        ...lockSteps(f),
        {
          match: /from "service_requests".*for update/,
          rows: [tableRow(serviceRequests, { ...f.request, status: "ready_for_repair" })],
        },
        { match: /from "service_request_events"/ },
        { match: /from "service_assignment_items".*for update/ },
        {
          match: /from "service_request_items".*for share/,
          rows: [
            [
              f.itemIds[0],
              condition === "inspected",
              condition === "started" ? now.toISOString() : null,
            ],
          ],
        },
      ]);
      await expect(
        createAssignmentMutations(q.db).mutate(
          f.principal,
          "assign",
          f.request.id,
          f.input,
          "e".repeat(64),
          now,
        ),
      ).rejects.toMatchObject({ code: "SERVICE_ASSIGNMENT_LOCKED" });
      expect(q.queries.at(-1)?.text).toBe("rollback");
      expect(q.queries.some((row) => /insert into "service_assignments"/.test(row.text))).toBe(
        false,
      );
    },
  );
});
