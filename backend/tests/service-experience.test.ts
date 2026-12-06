import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import * as schema from "../src/db/schema/index.js";
import { createWorkMutations } from "../src/modules/work/work.mutation.repository.js";
import { createWorkReads } from "../src/modules/work/work.read.repository.js";
import {
  acceptedCoverage,
  customerConfirmed,
  inspectionHash,
  servicePartsReady,
  workProgress,
} from "../src/modules/work/work.snapshot.js";
import { workCommand, hashCommand } from "../src/modules/work/work.validation.js";
import { requireApprovedEstimate } from "../src/modules/work/work.estimates.js";
import {
  workFixture,
  completionFixture,
  partFor,
  snapshotSteps,
  actorSteps,
} from "./work.helpers.js";
import { queryDatabase, tableRow } from "./query-db.helpers.js";
import { makePrincipal, now } from "./requests.helpers.js";

const hash = "d".repeat(64);
type Fixture = ReturnType<typeof workFixture>;
function command(f: Fixture, body: object) {
  return workCommand.parse({
    operationKey: randomUUID(),
    expectedRequestVersion: f.request.version,
    ...body,
  });
}
function start(f: Fixture, actor = f.principal) {
  return [
    ...actorSteps(actor),
    {
      match: /from "service_requests"[\s\S]*for update/,
      rows: [tableRow(schema.serviceRequests, f.request)],
    },
    { match: /from "service_request_events"/ },
  ];
}
function finish(notify = true) {
  return [
    { match: /update "service_requests"/ },
    { match: /insert into "service_request_events"/, rows: [[randomUUID()]] },
    ...(notify
      ? [
          { match: /select "id", "role", "email" from "users"/ },
          { match: /select "id" from "users"/ },
        ]
      : []),
  ];
}
function directFixture() {
  const f = workFixture();
  f.request.status = "ready_for_estimate";
  f.snapshot.selected = f.snapshot.selected.map((item) => ({ ...item, inspectionRequired: false }));
  f.snapshot.latest = [];
  f.snapshot.coverage = [];
  f.estimate.inspectionHash = inspectionHash(f.snapshot);
  return f;
}

describe("optional inspections and independent service work", () => {
  it("can quote a no-inspection request without assigning or sending a technician first", () => {
    const f = directFixture();
    f.snapshot.assignments = [];
    f.snapshot.items = [];
    expect(acceptedCoverage(f.snapshot, "inspection")).toBe(true);
    f.snapshot.published = f.estimate;
    expect(requireApprovedEstimate(f.snapshot)).toBe(f.estimate);
  });
  it("keeps existing published inspection fingerprints valid", () => {
    const f = workFixture();
    const previous = hashCommand(
      f.snapshot.assignments.map((group) => ({
        assignmentId: group.id,
        reportId: f.report.id,
        items: f.snapshot.items
          .filter((row) => row.assignmentId === group.id)
          .map((row) => row.requestItemId)
          .sort(),
      })),
    );
    expect(inspectionHash(f.snapshot)).toBe(previous);
  });
  it("does not invalidate a direct quote when staff later assigns the service", () => {
    const f = directFixture(),
      assigned = inspectionHash(f.snapshot);
    f.snapshot.assignments = [];
    f.snapshot.items = [];
    expect(inspectionHash(f.snapshot)).toBe(assigned);
  });
  it("still requires inspections for mandatory items in a mixed request", () => {
    const f = workFixture();
    f.snapshot.selected[0].inspectionRequired = false;
    f.snapshot.latest = [];
    f.snapshot.coverage = [];
    expect(acceptedCoverage(f.snapshot, "inspection")).toBe(false);
  });
  it("retains an earlier inspection for mandatory services when an unrelated service is waived and assigned elsewhere", () => {
    const f = workFixture();
    f.snapshot.selected[0].inspectionRequired = false;
    f.snapshot.items = f.snapshot.items.filter((scope) => scope.requestItemId !== f.itemIds[0]);
    expect(acceptedCoverage(f.snapshot, "inspection")).toBe(true);
  });
  it("commits staff's per-service plan, records audit and unlocks direct estimation", async () => {
    const f = workFixture();
    f.request.status = "under_review";
    const q = queryDatabase([
      ...start(f),
      ...snapshotSteps(f.snapshot),
      ...f.itemIds.map(() => ({ match: /update "service_request_items"/ })),
      ...finish(false),
    ]);
    await createWorkMutations(q.db).mutate(
      f.principal,
      f.request.id,
      command(f, {
        action: "service_plan",
        services: f.itemIds.map((id) => ({ id, inspectionRequired: false })),
      }),
      hash,
      now,
    );
    expect(q.pending).toHaveLength(0);
    expect(q.queries.at(-1)?.text).toBe("commit");
    expect(q.queries.find((row) => /update "service_requests"/.test(row.text))?.params).toContain(
      "ready_for_estimate",
    );
    expect(
      q.queries.find((row) => /insert into "service_request_events"/.test(row.text))?.params,
    ).toContain("service_plan_updated");
  });
  it("prevents changing inspection choices after an estimate has been published", async () => {
    const f = workFixture();
    f.snapshot.published = f.estimate;
    const q = queryDatabase([...start(f), ...snapshotSteps(f.snapshot)]);
    await expect(
      createWorkMutations(q.db).mutate(
        f.principal,
        f.request.id,
        command(f, {
          action: "service_plan",
          services: f.itemIds.map((id) => ({ id, inspectionRequired: false })),
        }),
        hash,
        now,
      ),
    ).rejects.toMatchObject({ status: 409 });
    expect(q.queries.at(-1)?.text).toBe("rollback");
    expect(q.queries.some((row) => /update "service_request_items"/.test(row.text))).toBe(false);
  });
  it("creates a direct estimate before assignments while retaining approval requirements", async () => {
    const f = directFixture();
    f.snapshot.assignments = [];
    f.snapshot.items = [];
    const draft = { ...f.estimate, status: "draft" as const, sentAt: null, decidedAt: null };
    const q = queryDatabase([
      ...start(f),
      ...snapshotSteps(f.snapshot),
      { match: /from "service_estimates"/ },
      {
        match: /insert into "service_estimates"/,
        rows: [tableRow(schema.serviceEstimates, draft)],
      },
      { match: /insert into "service_estimate_items"/ },
      ...finish(false),
    ]);
    await createWorkMutations(q.db).mutate(
      f.principal,
      f.request.id,
      command(f, {
        action: "estimate_save",
        scope: "Mow lawn and trim bushes",
        notes: "",
        items: [{ description: "Lawn service", quantity: 1, unitCents: 10000 }],
        parts: [],
      }),
      hash,
      now,
    );
    expect(q.pending).toHaveLength(0);
    expect(q.queries.some((row) => /update "service_request_items"/.test(row.text))).toBe(false);
    expect(q.queries.find((row) => /update "service_requests"/.test(row.text))?.params).toContain(
      "ready_for_estimate",
    );
  });
  it("starts lawn work while the refrigerator's part remains unavailable", async () => {
    const f = directFixture();
    f.request.status = "awaiting_parts";
    f.snapshot.published = f.estimate;
    f.snapshot.parts = [partFor(f, f.itemIds[1])];
    expect(servicePartsReady(f.snapshot, f.itemIds[0])).toBe(true);
    expect(servicePartsReady(f.snapshot, f.itemIds[1])).toBe(false);
    const q = queryDatabase([
      ...start(f),
      ...snapshotSteps(f.snapshot),
      { match: /from "users".*for share/, rows: [[f.technician.user.id, "technician", "active"]] },
      {
        match: /from "technician_profiles".*for share/,
        rows: [[f.technician.user.id, "verified"]],
      },
      { match: /from "service_appointments"/, rows: [[f.group.id]] },
      { match: /update "service_request_items"/ },
      ...finish(),
    ]);
    await createWorkMutations(q.db).mutate(
      f.principal,
      f.request.id,
      command(f, {
        action: "repair_start",
        id: f.estimate.id,
        expectedVersion: 1,
        requestItemIds: [f.itemIds[0]],
      }),
      hash,
      now,
    );
    const update = q.queries.find((row) => /update "service_request_items"/.test(row.text))!;
    expect(update.params).toContain(f.itemIds[0]);
    expect(update.params).not.toContain(f.itemIds[1]);
    expect(q.pending).toHaveLength(0);
  });
  it("blocks a selected service whose own or shared parts are unavailable", async () => {
    const f = directFixture();
    f.request.status = "awaiting_parts";
    f.snapshot.published = f.estimate;
    f.snapshot.parts = [partFor(f)];
    const q = queryDatabase([...start(f), ...snapshotSteps(f.snapshot)]);
    await expect(
      createWorkMutations(q.db).mutate(
        f.principal,
        f.request.id,
        command(f, {
          action: "repair_start",
          id: f.estimate.id,
          expectedVersion: 1,
          requestItemIds: [f.itemIds[0]],
        }),
        hash,
        now,
      ),
    ).rejects.toMatchObject({ code: "WORK_NOT_READY" });
    expect(q.queries.at(-1)?.text).toBe("rollback");
  });
  it("marks only the selected estimate parts ready", async () => {
    const f = directFixture();
    f.snapshot.published = f.estimate;
    f.request.status = "awaiting_parts";
    const first = partFor(f, f.itemIds[0]),
      second = { ...partFor(f, f.itemIds[1]), position: 1 };
    f.snapshot.parts = [first, second];
    const q = queryDatabase([
      ...start(f, f.customer),
      ...snapshotSteps(f.snapshot),
      { match: /update "service_estimate_parts"/ },
      ...finish(),
    ]);
    await createWorkMutations(q.db).mutate(
      f.customer,
      f.request.id,
      command(f, {
        action: "parts_ready",
        id: f.estimate.id,
        expectedVersion: 1,
        confirmed: true,
        partIds: [first.id],
      }),
      hash,
      now,
    );
    const update = q.queries.find((row) => /update "service_estimate_parts"/.test(row.text))!;
    expect(update.params).toContain(first.id);
    expect(update.params).not.toContain(second.id);
    expect(q.queries.find((row) => /update "service_requests"/.test(row.text))?.params).toContain(
      "awaiting_parts",
    );
    expect(q.pending).toHaveLength(0);
  });
});

describe("customer completion acceptance", () => {
  it("blocks staff closure despite accepted technical reports when the customer has not confirmed", async () => {
    const f = completionFixture(),
      q = queryDatabase([...start(f), ...snapshotSteps(f.snapshot)]);
    await expect(
      createWorkMutations(q.db).mutate(
        f.principal,
        f.request.id,
        command(f, { action: "close_request", note: "" }),
        hash,
        now,
      ),
    ).rejects.toMatchObject({ code: "CUSTOMER_CONFIRMATION_REQUIRED" });
    expect(q.queries.at(-1)?.text).toBe("rollback");
  });
  it("records a customer's confirmation for the exact current report and service items", async () => {
    const f = completionFixture();
    const rows = f.itemIds.map((requestItemId) => ({
      id: randomUUID(),
      requestId: f.request.id,
      requestItemId,
      reportId: f.completion.id,
      customerId: f.customer.user.id,
      decision: "confirmed",
      note: "",
      createdAt: now,
    }));
    const q = queryDatabase([
      ...start(f, f.customer),
      ...snapshotSteps(f.snapshot),
      {
        match: /from "service_reports".*for share/,
        rows: [tableRow(schema.serviceReports, f.completion)],
      },
      {
        match: /insert into "service_completion_responses"/,
        rows: rows.map((row) => tableRow(schema.serviceCompletionResponses, row)),
      },
      { match: /from "service_payments"/, rows: [] },
      ...finish(),
    ]);
    await createWorkMutations(q.db).mutate(
      f.customer,
      f.request.id,
      command(f, {
        action: "completion_respond",
        id: f.completion.id,
        expectedVersion: 1,
        requestItemIds: f.itemIds,
        decision: "confirmed",
        note: "",
      }),
      hash,
      now,
    );
    expect(q.queries.find((row) => /update "service_requests"/.test(row.text))?.params).toContain(
      "ready_to_close",
    );
    expect(q.pending).toHaveLength(0);
    expect(
      q.queries.find((row) => /from "service_requests"[\s\S]*for update/.test(row.text))?.params,
    ).toContain(f.customer.user.id);
  });
  it("keeps the request open when only one of several services is confirmed", () => {
    const f = completionFixture(true);
    f.snapshot.feedback.pop();
    expect(customerConfirmed(f.snapshot)).toBe(false);
    expect(workProgress(f.snapshot, f.request.status)).not.toBe("ready_to_close");
  });
  it("requires a fresh response after a corrected completion revision while preserving other accepted services", () => {
    const f = completionFixture(true),
      revised = { ...f.completion, id: randomUUID(), revision: 2 };
    f.snapshot.completion[0] = { itemId: f.itemIds[0], report: revised };
    f.snapshot.coverage.push({
      id: randomUUID(),
      requestId: f.request.id,
      requestItemId: f.itemIds[0],
      reportId: revised.id,
    });
    expect(acceptedCoverage(f.snapshot, "completion")).toBe(true);
    expect(customerConfirmed(f.snapshot)).toBe(false);
    f.snapshot.feedback.push({ ...f.snapshot.feedback[0], id: randomUUID(), reportId: revised.id });
    expect(customerConfirmed(f.snapshot)).toBe(true);
  });
  it.each(["staff", "admin", "technician"] as const)(
    "does not let %s supply a customer's confirmation",
    async (role) => {
      const f = completionFixture(),
        actor = makePrincipal(role);
      actor.technicianStatus = "verified";
      // A live parent lookup is still scoped to this actor; the helper then enforces customer-only writes.
      const q = queryDatabase([...start(f, actor)]);
      await expect(
        createWorkMutations(q.db).mutate(
          actor,
          f.request.id,
          command(f, {
            action: "completion_respond",
            id: f.completion.id,
            expectedVersion: 1,
            requestItemIds: f.itemIds,
            decision: "confirmed",
            note: "",
          }),
          hash,
          now,
        ),
      ).rejects.toMatchObject({ status: 403 });
      expect(
        q.queries.some((row) => /insert into "service_completion_responses"/.test(row.text)),
      ).toBe(false);
    },
  );
  it("saves an issue, notifies staff, and blocks closure until corrected work is accepted", async () => {
    const f = completionFixture(),
      response = {
        id: randomUUID(),
        requestId: f.request.id,
        requestItemId: f.itemIds[0],
        reportId: f.completion.id,
        customerId: f.customer.user.id,
        decision: "issue_reported",
        note: "The freezer is still warm.",
        createdAt: now,
      };
    const q = queryDatabase([
      ...start(f, f.customer),
      ...snapshotSteps(f.snapshot),
      {
        match: /from "service_reports".*for share/,
        rows: [tableRow(schema.serviceReports, f.completion)],
      },
      {
        match: /insert into "service_completion_responses"/,
        rows: [tableRow(schema.serviceCompletionResponses, response)],
      },
      ...finish(),
    ]);
    await createWorkMutations(q.db).mutate(
      f.customer,
      f.request.id,
      command(f, {
        action: "completion_respond",
        id: f.completion.id,
        expectedVersion: 1,
        requestItemIds: [f.itemIds[0]],
        decision: "issue_reported",
        note: response.note,
      }),
      hash,
      now,
    );
    expect(q.queries.find((row) => /update "service_requests"/.test(row.text))?.params).toContain(
      "completion_issue_reported",
    );
    expect(
      q.queries.find((row) => /insert into "service_request_events"/.test(row.text))?.params,
    ).not.toContain(response.note);
    expect(q.pending).toHaveLength(0);
  });
  it.each(["unshared", "stale", "already_responded", "foreign_service", "empty_issue"])(
    "rejects %s completion responses",
    async (reason) => {
      const f = completionFixture(reason === "already_responded");
      if (reason === "unshared") {
        f.completion.customerSummary = null;
      }
      const q = queryDatabase([
        ...start(f, f.customer),
        ...snapshotSteps(f.snapshot),
        {
          match: /from "service_reports".*for share/,
          rows: [tableRow(schema.serviceReports, f.completion)],
        },
      ]);
      await expect(
        createWorkMutations(q.db).mutate(
          f.customer,
          f.request.id,
          command(f, {
            action: "completion_respond",
            id: f.completion.id,
            expectedVersion: reason === "stale" ? 99 : 1,
            requestItemIds: [reason === "foreign_service" ? randomUUID() : f.itemIds[0]],
            decision: reason === "empty_issue" ? "issue_reported" : "confirmed",
            note: "",
          }),
          hash,
          now,
        ),
      ).rejects.toMatchObject({ status: reason === "empty_issue" ? 400 : 409 });
      expect(q.queries.at(-1)?.text).toBe("rollback");
      expect(
        q.queries.some((row) => /insert into "service_completion_responses"/.test(row.text)),
      ).toBe(false);
    },
  );
  it("exposes only the staff-shared summary and explicitly shared media to the customer", async () => {
    const f = completionFixture();
    f.completion.findings = "Private diagnostic notes";
    f.completion.reviewNote = "Internal staff note";
    const fileId = randomUUID();
    const q = queryDatabase([
      {
        match: /from "service_requests"/,
        rows: [[f.request.id, f.request.status, f.request.version]],
      },
      ...snapshotSteps(f.snapshot),
      { match: /from "service_estimates"/, rows: [tableRow(schema.serviceEstimates, f.estimate)] },
      { match: /from "service_estimate_items"/ },
      { match: /from "service_estimate_parts"/ },
      { match: /from "service_request_items"/, rows: f.itemIds.map((id) => [id, "Service"]) },
      { match: /from "service_appointments"/ },
      {
        match: /from "service_report_attachments"/,
        rows: [[fileId, f.completion.id, "completed.png", "image"]],
      },
    ]);
    const result = await createWorkReads(q.db).detail(f.customer, f.request.id);
    expect(result?.reports).toEqual([]);
    expect(result?.completions[0].summary).toBe(f.completion.customerSummary);
    expect(result?.completions[0].attachments[0].id).toBe(fileId);
    expect(JSON.stringify(result)).not.toContain("Private diagnostic notes");
    expect(JSON.stringify(result)).not.toContain("Internal staff note");
    const shared = q.queries.find((row) => row.text.includes('from "service_report_attachments"'))!;
    expect(shared.text).toContain('"customer_visible" =');
    expect(shared.params).toContain(true);
    expect(q.pending).toHaveLength(0);
  });
});
