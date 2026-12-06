import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import * as schema from "../src/db/schema/index.js";
import { createWorkMutations } from "../src/modules/work/work.mutation.repository.js";
import { createWorkReads } from "../src/modules/work/work.read.repository.js";
import { workCommand } from "../src/modules/work/work.validation.js";
import { completionFixture, snapshotSteps, actorSteps } from "./work.helpers.js";
import { queryDatabase, tableRow } from "./query-db.helpers.js";
import { now } from "./requests.helpers.js";

type Fixture = ReturnType<typeof completionFixture>;
const hash = "f".repeat(64);
function base(f: Fixture, technician = false) {
  const actor = technician ? f.technician : f.principal;
  return [
    ...actorSteps(actor),
    {
      match: /from "service_requests"[\s\S]*for update/,
      rows: [tableRow(schema.serviceRequests, f.request)],
    },
    { match: /from "service_request_events"/ },
  ];
}
function group(f: Fixture) {
  return [
    {
      match: /from "service_assignments".*for update/,
      rows: [tableRow(schema.serviceAssignments, f.group)],
    },
    {
      match: /from "service_assignment_items".*for update/,
      rows: f.snapshot.items.map((row) => tableRow(schema.serviceAssignmentItems, row)),
    },
  ];
}
function finish() {
  return [
    { match: /update "service_requests"/ },
    { match: /insert into "service_request_events"/, rows: [[randomUUID()]] },
    { match: /select "id", "role", "email" from "users"/ },
    { match: /select "id" from "users"/ },
  ];
}
function review(f: Fixture, extra: object = {}) {
  return workCommand.parse({
    operationKey: randomUUID(),
    expectedRequestVersion: f.request.version,
    action: "report_review",
    id: f.completion.id,
    expectedVersion: 1,
    decision: "accept",
    note: "Internal review",
    ...extra,
  });
}

describe("staff review and public completion sharing", () => {
  it("shares only a staff-written summary and selected evidence, without confirming on the customer's behalf", async () => {
    const f = completionFixture();
    f.request.status = "completion_review";
    f.completion.status = "submitted";
    f.completion.customerSummary = null;
    const after = structuredClone(f.snapshot),
      file = randomUUID(),
      privateFile = randomUUID(),
      summary = "Replaced the compressor and checked the refrigerator temperature.";
    after.completion.forEach((row) => {
      row.report.status = "accepted";
      row.report.customerSummary = summary;
      row.report.version = 2;
    });
    const q = queryDatabase([
      ...base(f),
      {
        match: /from "service_reports".*for update/,
        rows: [tableRow(schema.serviceReports, f.completion)],
      },
      ...group(f),
      ...snapshotSteps(f.snapshot),
      { match: /from "service_report_attachments"/, rows: [[file], [privateFile]] },
      { match: /update "service_reports"/ },
      { match: /update "service_report_attachments"/ },
      { match: /update "service_report_attachments"/ },
      { match: /update "service_reports"/ },
      ...snapshotSteps(after),
      ...finish(),
    ]);
    await createWorkMutations(q.db).mutate(
      f.principal,
      f.request.id,
      review(f, { customerSummary: summary, sharedAttachmentIds: [file] }),
      hash,
      now,
    );
    const sharing = q.queries.filter((row) => /update "service_report_attachments"/.test(row.text));
    expect(sharing[0].params).toContain(false);
    expect(sharing[1].params).toContain(true);
    expect(sharing[1].params).toContain(file);
    expect(sharing[1].params).not.toContain(privateFile);
    expect(
      q.queries.some((row) => /insert into "service_completion_responses"/.test(row.text)),
    ).toBe(false);
    expect(q.queries.find((row) => /update "service_requests"/.test(row.text))?.params).toContain(
      "awaiting_customer_confirmation",
    );
    expect(q.pending).toHaveLength(0);
  });
  it.each(["missing_summary", "foreign_photo"])(
    "rejects %s when accepting completed work",
    async (condition) => {
      const f = completionFixture();
      f.completion.status = "submitted";
      f.completion.customerSummary = null;
      const q = queryDatabase([
        ...base(f),
        {
          match: /from "service_reports".*for update/,
          rows: [tableRow(schema.serviceReports, f.completion)],
        },
        ...group(f),
        ...snapshotSteps(f.snapshot),
        ...(condition === "foreign_photo" ? [{ match: /from "service_report_attachments"/ }] : []),
      ]);
      await expect(
        createWorkMutations(q.db).mutate(
          f.principal,
          f.request.id,
          review(
            f,
            condition === "foreign_photo"
              ? { customerSummary: "Completed work", sharedAttachmentIds: [randomUUID()] }
              : {},
          ),
          hash,
          now,
        ),
      ).rejects.toMatchObject({
        code:
          condition === "foreign_photo" ? "INVALID_SHARED_EVIDENCE" : "COMPLETION_SUMMARY_REQUIRED",
      });
      expect(q.queries.at(-1)?.text).toBe("rollback");
      expect(q.queries.some((row) => /update "service_reports"/.test(row.text))).toBe(false);
    },
  );
  it("restricts customer media to their own accepted completion report and explicitly shared files", async () => {
    const f = completionFixture(),
      q = queryDatabase([{ match: /from "service_report_attachments"/ }]);
    await expect(
      createWorkReads(q.db).attachment(f.customer, f.completion.id, randomUUID()),
    ).resolves.toBeNull();
    expect(q.queries[0].params).toEqual(
      expect.arrayContaining([f.customer.user.id, "completion", "accepted", true]),
    );
    expect(q.queries[0].text).toContain('"customer_visible" =');
    expect(q.queries[0].text).toContain('"customer_summary" is not null');
  });
  it("lets the technician correct only the disputed service while retaining previously confirmed work", async () => {
    const f = completionFixture(true);
    f.request.status = "completion_issue_reported";
    f.snapshot.feedback[0].decision = "issue_reported";
    f.snapshot.feedback[0].note = "Still needs attention.";
    const revised = {
      ...f.completion,
      id: randomUUID(),
      revision: 2,
      version: 1,
      status: "submitted" as const,
      customerSummary: null,
      reviewedAt: null,
      reviewedBy: null,
    };
    const q = queryDatabase([
      ...base(f, true),
      ...group(f),
      ...snapshotSteps(f.snapshot),
      { match: /from "service_reports"/, rows: [tableRow(schema.serviceReports, f.completion)] },
      { match: /insert into "service_reports"/, rows: [tableRow(schema.serviceReports, revised)] },
      { match: /insert into "service_report_items"/ },
      { match: /from "service_report_attachments"/ },
      ...finish(),
    ]);
    const input = workCommand.parse({
      operationKey: randomUUID(),
      expectedRequestVersion: f.request.version,
      action: "report_save",
      assignmentId: f.group.id,
      requestItemIds: [f.itemIds[0]],
      kind: "completion",
      actualDate: "2026-11-03",
      outcome: "completed",
      findings: "Addressed the customer's concern and checked the service again.",
      recommendations: "Checks passed",
      parts: "",
      submit: true,
    });
    await createWorkMutations(q.db).mutate(f.technician, f.request.id, input, hash, now);
    const coverage = q.queries.find((row) => /insert into "service_report_items"/.test(row.text))!;
    expect(coverage.params).toContain(f.itemIds[0]);
    expect(coverage.params).not.toContain(f.itemIds[1]);
    expect(
      q.queries.some(
        (row) => /update|delete/.test(row.text) && /service_completion_responses/.test(row.text),
      ),
    ).toBe(false);
    expect(q.pending).toHaveLength(0);
  });
});
