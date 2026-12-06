import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import * as schema from "../src/db/schema/index.js";
import { createWorkMutations } from "../src/modules/work/work.mutation.repository.js";
import { saveEstimate, sendEstimate } from "../src/modules/work/work.estimates.js";
import { workCommand } from "../src/modules/work/work.validation.js";
import { queryDatabase, tableRow } from "./query-db.helpers.js";
import {
  actorSteps,
  snapshotSteps,
  workFixture,
  partFor,
  completionFixture,
} from "./work.helpers.js";
import { now } from "./requests.helpers.js";
import type { Principal } from "../src/modules/auth/auth.types.js";

const hash = "b".repeat(64);
function command(f: ReturnType<typeof workFixture>, action: Record<string, unknown>) {
  return workCommand.parse({
    operationKey: randomUUID(),
    expectedRequestVersion: f.request.version,
    ...action,
  });
}
function start(f: ReturnType<typeof workFixture>, actor: Principal = f.principal) {
  return [
    ...actorSteps(actor),
    {
      match: /from "service_requests"[\s\S]*for update/,
      rows: [tableRow(schema.serviceRequests, f.request)],
    },
    { match: /from "service_request_events"/, rows: [] },
  ];
}
const end = (email = true) => [
  { match: /update "service_requests"/ },
  { match: /insert into "service_request_events"/, rows: [[randomUUID()]] },
  ...(email ? [{ match: /select "id", "role", "email" from "users"/, rows: [] }] : []),
  { match: /select "id" from "users"/, rows: [] },
];
describe("workflow transactions using production Drizzle queries", () => {
  it("submits completion evidence against the current approved estimate after repair start", async () => {
    const f = workFixture();
    f.snapshot.published = f.estimate;
    const current = { ...f, request: { ...f.request, status: "repair_in_progress" as const } };
    const completion = {
      ...f.report,
      id: randomUUID(),
      kind: "completion" as const,
      appointmentId: null,
      estimateId: f.estimate.id,
      status: "submitted" as const,
      reviewedAt: null,
      reviewedBy: null,
    };
    const q = queryDatabase([
      ...start(current, f.technician),
      {
        match: /from "service_assignments".*for update/,
        rows: [tableRow(schema.serviceAssignments, f.group)],
      },
      {
        match: /from "service_assignment_items".*for update/,
        rows: f.snapshot.items.map((row) => tableRow(schema.serviceAssignmentItems, row)),
      },
      ...snapshotSteps(f.snapshot),
      { match: /from "service_reports"/ },
      {
        match: /insert into "service_reports"/,
        rows: [tableRow(schema.serviceReports, completion)],
      },
      { match: /insert into "service_report_items"/ },
      { match: /from "service_report_attachments"/ },
      ...end(),
    ]);
    await createWorkMutations(q.db).mutate(
      f.technician,
      f.request.id,
      command(f, {
        action: "report_save",
        assignmentId: f.group.id,
        kind: "completion",
        actualDate: "2026-11-03",
        outcome: "completed",
        findings: "Replaced compressor and checked cooling.",
        recommendations: "Cooling and wiring checks passed.",
        parts: "Customer supplied compressor",
        submit: true,
      }),
      hash,
      now,
    );
    expect(
      q.queries.find((row) => /insert into "service_reports"/.test(row.text))?.params,
    ).toContain(f.estimate.id);
    expect(q.queries.find((row) => /update "service_requests"/.test(row.text))?.params).toContain(
      "completion_review",
    );
    expect(q.pending).toHaveLength(0);
    const event = q.queries.find((query) =>
      /insert into "service_request_events"/.test(query.text),
    );
    expect(
      event?.params.some(
        (value) =>
          typeof value === "string" &&
          value.includes(JSON.stringify({ actorName: f.technician.user.fullName }).slice(1, -1)),
      ),
    ).toBe(true);
  });
  it("blocks repair when a technician was suspended after the coverage read", async () => {
    const f = workFixture();
    f.snapshot.published = f.estimate;
    const q = queryDatabase([
      ...start({ ...f, request: { ...f.request, status: "ready_for_repair" } }),
      ...snapshotSteps(f.snapshot),
      {
        match: /from "users".*for share/,
        rows: [[f.technician.user.id, "technician", "suspended"]],
      },
      {
        match: /from "technician_profiles".*for share/,
        rows: [[f.technician.user.id, "verified"]],
      },
    ]);
    await expect(
      createWorkMutations(q.db).mutate(
        f.principal,
        f.request.id,
        command(f, { action: "repair_start", id: f.estimate.id, expectedVersion: 1 }),
        hash,
        now,
      ),
    ).rejects.toMatchObject({ code: "REPAIR_NOT_READY" });
    expect(q.queries.at(-1)?.text).toBe("rollback");
    expect(q.queries.some((row) => /update "service_requests"/.test(row.text))).toBe(false);
  });
  it("rolls back a workflow update and event when its bell write fails", async () => {
    const f = workFixture();
    f.snapshot.published = f.estimate;
    f.snapshot.parts = [partFor(f)];
    const q = queryDatabase([
      ...start({ ...f, request: { ...f.request, status: "awaiting_parts" } }, f.customer),
      ...snapshotSteps(f.snapshot),
      { match: /update "service_estimate_parts"/ },
      ...end().slice(0, 3),
      { match: /select "id" from "users"/, rows: [[f.principal.user.id]] },
      { match: /insert into "user_notifications"/, error: new Error("Inbox unavailable") },
    ]);
    await expect(
      createWorkMutations(q.db).mutate(
        f.customer,
        f.request.id,
        command(f, {
          action: "parts_ready",
          id: f.estimate.id,
          expectedVersion: 1,
          confirmed: true,
        }),
        hash,
        now,
      ),
    ).rejects.toThrow();
    expect(q.queries.at(-1)?.text).toBe("rollback");
    expect(q.queries.some((row) => row.text === "commit")).toBe(false);
  });
  it("submits an inspection with a fixed scope, audit event and staff notice atomically", async () => {
    const f = workFixture();
    const submitted = {
      ...f.report,
      status: "submitted" as const,
      reviewedAt: null,
      reviewedBy: null,
    };
    const input = command(f, {
      action: "report_save",
      assignmentId: f.group.id,
      appointmentId: f.visit.id,
      kind: "inspection",
      actualDate: "2026-11-03",
      outcome: "completed",
      findings: f.report.findings,
      recommendations: f.report.recommendations,
      parts: "Compressor",
      submit: true,
    });
    const q = queryDatabase([
      ...start(f, f.technician),
      {
        match: /from "service_assignments".*for update/,
        rows: [tableRow(schema.serviceAssignments, f.group)],
      },
      {
        match: /from "service_assignment_items".*for update/,
        rows: f.snapshot.items.map((row) => tableRow(schema.serviceAssignmentItems, row)),
      },
      ...snapshotSteps({ ...f.snapshot, latest: [], coverage: [] }),
      {
        match: /from "service_appointments".*for share/,
        rows: [tableRow(schema.serviceAppointments, f.visit)],
      },
      { match: /from "service_reports"/ },
      {
        match: /insert into "service_reports"/,
        rows: [tableRow(schema.serviceReports, submitted)],
      },
      { match: /insert into "service_report_items"/ },
      { match: /from "service_report_attachments"/ },
      ...end().slice(0, 3),
      { match: /select "id" from "users"/, rows: [[f.principal.user.id]] },
      { match: /insert into "user_notifications"/ },
    ]);
    await expect(
      createWorkMutations(q.db).mutate(f.technician, f.request.id, input, hash, now),
    ).resolves.toEqual({ requestId: f.request.id, replayed: false });
    expect(q.pending).toHaveLength(0);
    expect(
      q.queries.find((row) => /insert into "service_report_items"/.test(row.text))?.params,
    ).toEqual(expect.arrayContaining(f.itemIds));
    expect(
      q.queries.find((row) => /insert into "service_request_events"/.test(row.text))?.params,
    ).toContain("inspection_submitted");
    expect(q.queries.at(-1)?.text).toBe("commit");
  });
  it("moves to estimate preparation only after the last inspection is accepted", async () => {
    const f = workFixture(),
      submitted = { ...f.report, status: "submitted" as const };
    const q = queryDatabase([
      ...start(f),
      {
        match: /from "service_reports".*for update/,
        rows: [tableRow(schema.serviceReports, submitted)],
      },
      {
        match: /from "service_assignments".*for update/,
        rows: [tableRow(schema.serviceAssignments, f.group)],
      },
      {
        match: /from "service_assignment_items".*for update/,
        rows: f.snapshot.items.map((row) => tableRow(schema.serviceAssignmentItems, row)),
      },
      ...snapshotSteps({ ...f.snapshot, latest: [submitted] }),
      { match: /update "service_reports"/ },
      ...snapshotSteps(f.snapshot),
      ...end(false),
    ]);
    await createWorkMutations(q.db).mutate(
      f.principal,
      f.request.id,
      command(f, {
        action: "report_review",
        id: f.report.id,
        expectedVersion: 1,
        decision: "accept",
        note: "Reviewed the findings.",
      }),
      hash,
      now,
    );
    expect(q.queries.find((row) => /update "service_requests"/.test(row.text))?.params).toContain(
      "ready_for_estimate",
    );
    expect(q.pending).toHaveLength(0);
  });
  it("saves an estimate draft with integer-priced lines and separate unpriced parts", async () => {
    const f = workFixture();
    const draft = { ...f.estimate, status: "draft" as const, sentAt: null, decidedAt: null };
    const input = command(f, {
      action: "estimate_save",
      scope: f.estimate.scope,
      notes: "",
      items: [{ description: "Compressor labor", quantity: 2, unitCents: 12500 }],
      parts: [{ description: "Compatible compressor", quantity: 1 }],
    });
    const q = queryDatabase([
      ...start(f),
      ...snapshotSteps(f.snapshot),
      { match: /from "service_estimates"/ },
      {
        match: /insert into "service_estimates"/,
        rows: [tableRow(schema.serviceEstimates, draft)],
      },
      { match: /insert into "service_estimate_items"/ },
      { match: /insert into "service_estimate_parts"/ },
      ...end().slice(0, 2),
    ]);
    await createWorkMutations(q.db).mutate(f.principal, f.request.id, input, hash, now);
    expect(q.pending).toHaveLength(0);
    expect(
      q.queries.find((row) => /insert into "service_estimates"/.test(row.text))?.params,
    ).toContain(25000);
    expect(q.queries.some((row) => /user_notifications/.test(row.text))).toBe(false);
    expect(q.queries.at(-1)?.text).toBe("commit");
  });
  it("publishes a new immutable revision, supersedes earlier estimates and asks for fresh approval", async () => {
    const f = workFixture();
    f.snapshot.published = f.estimate;
    f.snapshot.draft = {
      ...f.estimate,
      id: randomUUID(),
      revision: 2,
      status: "draft",
      sentAt: null,
      decidedAt: null,
    };
    const q = queryDatabase([
      ...start(f),
      ...snapshotSteps(f.snapshot),
      {
        match: /from "service_estimate_items"/,
        rows: [
          tableRow(schema.serviceEstimateItems, {
            id: randomUUID(),
            estimateId: f.snapshot.draft.id,
            description: "Labor",
            quantity: 1,
            unitCents: 25000,
            position: 0,
          }),
        ],
      },
      { match: /update "service_estimates"/ },
      { match: /update "service_estimates"/ },
      ...end(),
    ]);
    await createWorkMutations(q.db).mutate(
      f.principal,
      f.request.id,
      command(f, { action: "estimate_send", id: f.snapshot.draft.id, expectedVersion: 1 }),
      hash,
      now,
    );
    const supersede = q.queries.find((row) => /update "service_estimates"/.test(row.text))!;
    expect(supersede.params).toContain("superseded");
    expect(supersede.text).not.toContain('"scope" =');
    expect(supersede.text).not.toContain('"decided_at" =');
    expect(q.queries.find((row) => /update "service_requests"/.test(row.text))?.params).toContain(
      "awaiting_approval",
    );
    expect(q.pending).toHaveLength(0);
  });
  it.each([true, false])(
    "customer approval selects the parts gate, required parts=%s",
    async (required) => {
      const f = workFixture();
      f.snapshot.published = { ...f.estimate, status: "sent", decidedAt: null };
      const request = { ...f.request, status: "awaiting_approval" as const };
      const q = queryDatabase([
        ...start({ ...f, request }, f.customer),
        ...snapshotSteps(f.snapshot),
        { match: /update "service_estimates"/ },
        { match: /from "service_estimate_parts"/, rows: required ? [[randomUUID()]] : [] },
        ...end(),
      ]);
      await createWorkMutations(q.db).mutate(
        f.customer,
        f.request.id,
        command(f, {
          action: "estimate_decide",
          id: f.estimate.id,
          expectedVersion: 1,
          decision: "accept",
          note: "",
        }),
        hash,
        now,
      );
      expect(
        q.queries.find((row) => /from "service_requests".*for update/.test(row.text))?.params,
      ).toContain(f.customer.user.id);
      expect(q.queries.find((row) => /update "service_requests"/.test(row.text))?.params).toContain(
        required ? "awaiting_parts" : "ready_for_repair",
      );
      expect(q.pending).toHaveLength(0);
    },
  );
  it.each(["parts_ready", "repair_start"] as const)(
    "enforces the approved estimate for %s",
    async (action) => {
      const f = workFixture();
      f.snapshot.published = f.estimate;
      if (action === "parts_ready") f.snapshot.parts = [partFor(f)];
      const actor = action === "parts_ready" ? f.customer : f.principal;
      const request = {
        ...f.request,
        status:
          action === "parts_ready" ? ("awaiting_parts" as const) : ("ready_for_repair" as const),
      };
      const q = queryDatabase([
        ...start({ ...f, request }, actor),
        ...snapshotSteps(f.snapshot),
        ...(action === "repair_start"
          ? [
              {
                match: /from "users".*for share/,
                rows: [[f.technician.user.id, "technician", "active"]],
              },
              {
                match: /from "technician_profiles".*for share/,
                rows: [[f.technician.user.id, "verified"]],
              },
              { match: /from "service_appointments"/, rows: [[f.group.id]] },
              { match: /update "service_request_items"/ },
            ]
          : [{ match: /update "service_estimate_parts"/ }]),
        ...end(),
      ]);
      await createWorkMutations(q.db).mutate(
        actor,
        request.id,
        command(f, {
          action,
          id: f.estimate.id,
          expectedVersion: 1,
          ...(action === "parts_ready" ? { confirmed: true } : {}),
        }),
        hash,
        now,
      );
      expect(q.queries.find((row) => /update "service_requests"/.test(row.text))?.params).toContain(
        action === "parts_ready" ? "ready_for_repair" : "repair_in_progress",
      );
      expect(q.pending).toHaveLength(0);
    },
  );
  it("closes only after payment plus staff and customer acceptance of every current completion", async () => {
    const f = completionFixture(true);
    const request = f.request;
    const q = queryDatabase([
      ...start({ ...f, request }),
      ...snapshotSteps(f.snapshot),
      {
        match: /from "service_payments"/,
        rows: [
          tableRow(schema.servicePayments, {
            id: randomUUID(),
            requestId: request.id,
            estimateId: f.estimate.id,
            amountCents: f.estimate.totalCents,
            currency: f.estimate.currency,
            status: "paid",
            method: "stripe",
          }),
        ],
      },
      ...end(),
    ]);
    await createWorkMutations(q.db).mutate(
      f.principal,
      request.id,
      command(f, { action: "close_request", note: "All work reviewed." }),
      hash,
      now,
    );
    expect(q.queries.find((row) => /update "service_requests"/.test(row.text))?.params).toContain(
      "closed",
    );
    expect(q.pending).toHaveLength(0);
  });
  it.each(["completion_review", "ready_for_repair"] as const)(
    "blocks closure shortcuts from %s without accepted completion coverage",
    async (status) => {
      const f = workFixture();
      f.snapshot.published = f.estimate;
      const q = queryDatabase([
        ...start({ ...f, request: { ...f.request, status } }),
        ...snapshotSteps(f.snapshot),
      ]);
      await expect(
        createWorkMutations(q.db).mutate(
          f.principal,
          f.request.id,
          command(f, { action: "close_request", note: "" }),
          hash,
          now,
        ),
      ).rejects.toMatchObject({ code: "COMPLETION_REVIEWS_REQUIRED" });
      expect(q.queries.at(-1)?.text).toBe("rollback");
      expect(q.queries.some((row) => /update "service_requests"/.test(row.text))).toBe(false);
    },
  );
  it("rejects repair start before customer approval and parts readiness", async () => {
    const f = workFixture();
    f.snapshot.published = { ...f.estimate, status: "sent" };
    const q = queryDatabase([...start(f), ...snapshotSteps(f.snapshot)]);
    await expect(
      createWorkMutations(q.db).mutate(
        f.principal,
        f.request.id,
        command(f, { action: "repair_start", id: f.estimate.id, expectedVersion: 1 }),
        hash,
        now,
      ),
    ).rejects.toMatchObject({ status: 409 });
    expect(q.queries.at(-1)?.text).toBe("rollback");
  });
  it("replays a committed action even after closure without duplicate events or notices", async () => {
    const f = workFixture(),
      input = command(f, { action: "close_request", note: "" });
    const steps = start({ ...f, request: { ...f.request, status: "closed", version: 8 } });
    steps.at(-1)!.rows = [
      tableRow(schema.serviceRequestEvents, {
        requestId: f.request.id,
        operationKey: input.operationKey,
        payloadHash: hash,
        actorUserId: f.principal.user.id,
      }),
    ];
    const q = queryDatabase(steps);
    await expect(
      createWorkMutations(q.db).mutate(f.principal, f.request.id, input, hash, now),
    ).resolves.toMatchObject({ replayed: true });
    expect(
      q.queries.some((row) => /insert|update /.test(row.text) && !row.text.includes("for update")),
    ).toBe(false);
  });
  it.each(["save", "send"])("prevents %s of an estimate after repair has begun", async (action) => {
    const f = workFixture(),
      q = queryDatabase();
    const request = { ...f.request, status: "repair_in_progress" as const };
    const input =
      action === "save"
        ? command(f, {
            action: "estimate_save",
            scope: "Repair",
            notes: "",
            items: [{ description: "Labor", quantity: 1, unitCents: 100 }],
            parts: [],
          })
        : command(f, { action: "estimate_send", id: f.estimate.id, expectedVersion: 1 });
    // Test the production helpers without executing or connecting a database transaction.
    const run =
      action === "save"
        ? saveEstimate(q.db as never, f.principal, request, input as never, now)
        : sendEstimate(q.db as never, f.principal, request, input as never, now);
    await expect(run).rejects.toMatchObject({ status: 409 });
    expect(q.queries).toHaveLength(0);
  });
});
