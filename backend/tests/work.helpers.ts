import { randomUUID } from "node:crypto";
import * as schema from "../src/db/schema/index.js";
import { assignmentFixture } from "./assignments.helpers.js";
import { makePrincipal, now } from "./requests.helpers.js";
import { tableRow } from "./query-db.helpers.js";
import { inspectionHash, type WorkSnapshot } from "../src/modules/work/work.snapshot.js";
import type { Principal } from "../src/modules/auth/auth.types.js";

export function workFixture() {
  const base = assignmentFixture();
  const technician = {
    ...makePrincipal("technician"),
    user: base.technician,
    technicianStatus: "verified" as const,
  };
  const customer = makePrincipal("customer");
  const request: typeof schema.serviceRequests.$inferSelect = {
    ...base.request,
    customerId: customer.user.id,
    status: "inspection_review",
  };
  const report: typeof schema.serviceReports.$inferSelect = {
    id: randomUUID(),
    requestId: request.id,
    assignmentId: base.group.id,
    appointmentId: base.visit.id,
    estimateId: null,
    authorId: technician.user.id,
    kind: "inspection",
    revision: 1,
    version: 1,
    status: "accepted",
    outcome: "completed",
    actualDate: "2026-11-03",
    findings: "The refrigerator compressor has failed.",
    recommendations: "Replace the compressor and check wiring.",
    parts: "Compressor",
    reviewNote: "",
    customerSummary: null,
    reviewedBy: base.principal.user.id,
    reviewedAt: now,
    submittedAt: now,
    createdAt: now,
    updatedAt: now,
  };
  const snapshot: WorkSnapshot = {
    assignments: [
      {
        id: base.group.id,
        technicianId: technician.user.id,
        name: technician.user.fullName,
        role: "technician",
        accountStatus: "active",
        verification: "verified",
      },
    ],
    selected: base.itemIds.map((id) => ({
      id,
      inspectionRequired: true,
      workStartedAt: null,
      workEstimateId: null,
    })),
    completion: [],
    parts: [],
    feedback: [],
    legacyStarted: false,
    legacyPartsReady: false,
    items: base.itemIds.map((requestItemId) => ({
      id: randomUUID(),
      requestId: request.id,
      requestItemId,
      assignmentId: base.group.id,
      releasedAt: null,
      createdAt: now,
    })),
    latest: [report],
    coverage: base.itemIds.map((requestItemId) => ({
      id: randomUUID(),
      requestId: request.id,
      reportId: report.id,
      requestItemId,
    })),
    published: undefined,
    draft: undefined,
  };
  const estimate: typeof schema.serviceEstimates.$inferSelect = {
    id: randomUUID(),
    requestId: request.id,
    revision: 1,
    version: 1,
    status: "accepted",
    scope: "Replace the compressor and fix the electrical connection.",
    notes: "",
    currency: "USD",
    totalCents: 25000,
    inspectionHash: inspectionHash(snapshot),
    createdBy: base.principal.user.id,
    sentAt: now,
    decidedAt: now,
    decisionNote: "",
    createdAt: now,
    updatedAt: now,
  };
  return { ...base, request, technician, customer, report, snapshot, estimate };
}
export function snapshotSteps(snapshot: WorkSnapshot) {
  return [
    {
      match: /from "service_assignments"/,
      rows: snapshot.assignments.map((row) => [
        row.id,
        row.technicianId,
        row.name,
        row.role,
        row.accountStatus,
        row.verification,
      ]),
    },
    {
      match: /from "service_assignment_items"/,
      rows: snapshot.items.map((row) => tableRow(schema.serviceAssignmentItems, row)),
    },
    {
      match: /from "service_request_items"/,
      rows: snapshot.selected.map((row) => [
        row.id,
        row.inspectionRequired,
        row.workStartedAt?.toISOString() ?? null,
        row.workEstimateId,
      ]),
    },
    ...(snapshot.assignments.length
      ? [
          {
            match: /select distinct on.*from "service_reports"/,
            rows: snapshot.latest.map((row) => tableRow(schema.serviceReports, row)),
          },
        ]
      : []),
    ...(snapshot.latest.some((row) => row.kind === "completion")
      ? [
          {
            match: /from "service_report_items"/,
            rows: snapshot.completion.map((row) => [
              row.itemId,
              ...tableRow(schema.serviceReports, row.report),
            ]),
          },
        ]
      : []),
    ...(snapshot.latest.length
      ? [
          {
            match: /from "service_report_items"/,
            rows: snapshot.coverage.map((row) => tableRow(schema.serviceReportItems, row)),
          },
        ]
      : []),
    {
      match: /from "service_estimates"/,
      rows: snapshot.published ? [tableRow(schema.serviceEstimates, snapshot.published)] : [],
    },
    {
      match: /from "service_estimates"/,
      rows: snapshot.draft ? [tableRow(schema.serviceEstimates, snapshot.draft)] : [],
    },
    ...(snapshot.published?.status === "accepted"
      ? [
          {
            match: /from "service_estimate_parts"/,
            rows: snapshot.parts.map((row) => tableRow(schema.serviceEstimateParts, row)),
          },
        ]
      : []),
    ...(snapshot.completion.length
      ? [
          {
            match: /from "service_completion_responses"/,
            rows: snapshot.feedback.map((row) => tableRow(schema.serviceCompletionResponses, row)),
          },
        ]
      : []),
  ];
}
export function actorSteps(principal: Principal) {
  return [
    { match: /from "users".*for update/, rows: [tableRow(schema.users, principal.user)] },
    { match: /from "auth_sessions".*for update/, rows: [[principal.sessionId]] },
    { match: /from "auth_identities"/, rows: [[false]] },
    ...(principal.user.role === "technician"
      ? [
          {
            match: /from "technician_profiles".*for share/,
            rows: [
              [randomUUID(), principal.user.id, "verified", now.toISOString(), now.toISOString()],
            ],
          },
        ]
      : []),
  ];
}

export function partFor(
  f: ReturnType<typeof workFixture>,
  requestItemId: string | null = null,
): typeof schema.serviceEstimateParts.$inferSelect {
  return {
    id: randomUUID(),
    estimateId: f.estimate.id,
    description: "Required compressor",
    quantity: 1,
    position: 0,
    requestItemId,
    readyAt: null,
    readyBy: null,
  };
}
export function completionFixture(confirmed = false) {
  const f = workFixture();
  f.snapshot.published = f.estimate;
  const completion: typeof schema.serviceReports.$inferSelect = {
    ...f.report,
    id: randomUUID(),
    kind: "completion",
    appointmentId: null,
    estimateId: f.estimate.id,
    customerSummary:
      "Replaced the compressor and checked cooling. The approved services are complete.",
  };
  f.snapshot.latest.push(completion);
  f.snapshot.coverage.push(
    ...f.itemIds.map((requestItemId) => ({
      id: randomUUID(),
      requestId: f.request.id,
      requestItemId,
      reportId: completion.id,
    })),
  );
  f.snapshot.completion = f.itemIds.map((itemId) => ({ itemId, report: completion }));
  f.snapshot.selected = f.snapshot.selected.map((item) => ({
    ...item,
    workStartedAt: now,
    workEstimateId: f.estimate.id,
  }));
  if (confirmed)
    f.snapshot.feedback = f.itemIds.map((requestItemId) => ({
      id: randomUUID(),
      requestId: f.request.id,
      requestItemId,
      reportId: completion.id,
      customerId: f.customer.user.id,
      decision: "confirmed",
      note: "",
      createdAt: now,
    }));
  f.request.status = confirmed ? "ready_to_close" : "awaiting_customer_confirmation";
  return { ...f, completion };
}
