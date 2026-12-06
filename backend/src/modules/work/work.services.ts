import { and, asc, eq, inArray } from "drizzle-orm";
import {
  serviceRequestItems as items,
  serviceEstimateParts as parts,
  serviceReports as reports,
  serviceReportAttachments as files,
  serviceCompletionResponses as responses,
  serviceAppointments as visits,
  users,
  technicianProfiles,
} from "../../db/schema/index.js";
import type { RequestTransaction } from "../requests/requests.policy.js";
import type { RequestRow } from "../requests/requests.types.js";
import type { Principal } from "../auth/auth.types.js";
import type { WorkCommand } from "./work.validation.js";
import { workChanged, workRole } from "./work.policy.js";
import {
  workSnapshot,
  workProgress,
  serviceStarted,
  servicePartsReady,
  workHasStarted,
  completionFor,
  responseFor,
} from "./work.snapshot.js";
import { requireApprovedEstimate } from "./work.estimates.js";
import { AppError } from "../../middleware/errors.js";
const distinct = (ids: string[]) => new Set(ids).size === ids.length;

export async function saveServicePlan(
  tx: RequestTransaction,
  principal: Principal,
  request: RequestRow,
  input: Extract<WorkCommand, { action: "service_plan" }>,
  now: Date,
) {
  workRole(principal, ["staff"]);
  const snapshot = await workSnapshot(tx, request.id, request);
  if (request.status === "submitted" || snapshot.published || workHasStarted(snapshot))
    throw workChanged();
  if (
    !distinct(input.services.map((row) => row.id)) ||
    input.services.length !== snapshot.selected.length ||
    input.services.some((row) => !snapshot.selected.some((item) => item.id === row.id))
  )
    throw new AppError(
      400,
      "INVALID_SERVICE_PLAN",
      "Choose an inspection option for every selected service.",
    );
  for (const service of input.services)
    await tx
      .update(items)
      .set({ inspectionRequired: service.inspectionRequired, updatedAt: now })
      .where(and(eq(items.id, service.id), eq(items.requestId, request.id)));
  snapshot.selected = snapshot.selected.map((item) => ({
    ...item,
    inspectionRequired: input.services.find((row) => row.id === item.id)!.inspectionRequired,
  }));
  return { status: workProgress(snapshot, "under_review") };
}
export async function confirmParts(
  tx: RequestTransaction,
  principal: Principal,
  request: RequestRow,
  input: Extract<WorkCommand, { action: "parts_ready" }>,
  now: Date,
) {
  workRole(principal, ["customer"]);
  const snapshot = await workSnapshot(tx, request.id, request),
    estimate = requireApprovedEstimate(snapshot);
  if (estimate.id !== input.id || estimate.version !== input.expectedVersion) throw workChanged();
  const ids =
    input.partIds ?? snapshot.parts.filter((part) => !part.readyAt).map((part) => part.id);
  if (
    !ids.length ||
    !distinct(ids) ||
    ids.some((id) => !snapshot.parts.some((part) => part.id === id))
  )
    throw new AppError(
      400,
      "INVALID_PARTS",
      "Choose required parts from the current approved estimate.",
    );
  await tx
    .update(parts)
    .set({ readyAt: now, readyBy: principal.user.id })
    .where(and(eq(parts.estimateId, estimate.id), inArray(parts.id, ids)));
  snapshot.parts = snapshot.parts.map((part) =>
    ids.includes(part.id) ? { ...part, readyAt: now, readyBy: principal.user.id } : part,
  );
  return { status: workProgress(snapshot, request.status), estimateId: estimate.id };
}
export async function startServices(
  tx: RequestTransaction,
  principal: Principal,
  request: RequestRow,
  input: Extract<WorkCommand, { action: "repair_start" }>,
  now: Date,
) {
  workRole(principal, ["staff"]);
  const snapshot = await workSnapshot(tx, request.id, request),
    estimate = requireApprovedEstimate(snapshot);
  if (estimate.id !== input.id || estimate.version !== input.expectedVersion) throw workChanged();
  const ids =
    input.requestItemIds ??
    snapshot.selected
      .filter((item) => !serviceStarted(snapshot, item.id) && servicePartsReady(snapshot, item.id))
      .map((item) => item.id);
  if (
    !ids.length ||
    !distinct(ids) ||
    ids.some(
      (id) =>
        !snapshot.selected.some((item) => item.id === id) ||
        serviceStarted(snapshot, id) ||
        !servicePartsReady(snapshot, id),
    )
  )
    throw new AppError(
      409,
      "WORK_NOT_READY",
      "Choose services with approved scope and all their required parts ready.",
    );
  const assigned = ids.map((id) =>
    snapshot.assignments.find((group) =>
      snapshot.items.some((scope) => scope.requestItemId === id && scope.assignmentId === group.id),
    ),
  );
  if (assigned.some((group) => !group))
    throw new AppError(
      409,
      "ASSIGNMENT_REQUIRED",
      "Assign a verified technician before starting each service.",
    );
  const technicianIds = [...new Set(assigned.map((group) => group!.technicianId))].sort();
  const liveUsers = await tx
    .select({ id: users.id, role: users.role, status: users.accountStatus })
    .from(users)
    .where(inArray(users.id, technicianIds))
    .orderBy(asc(users.id))
    .for("share");
  const profiles = await tx
    .select({ id: technicianProfiles.userId, status: technicianProfiles.status })
    .from(technicianProfiles)
    .where(inArray(technicianProfiles.userId, technicianIds))
    .orderBy(asc(technicianProfiles.userId))
    .for("share");
  if (
    liveUsers.length !== technicianIds.length ||
    profiles.length !== technicianIds.length ||
    liveUsers.some((user) => user.role !== "technician" || user.status !== "active") ||
    profiles.some((profile) => profile.status !== "verified")
  )
    throw new AppError(
      409,
      "REPAIR_NOT_READY",
      "Choose active verified technicians before starting work.",
    );
  const groupIds = [...new Set(assigned.map((group) => group!.id))];
  const appointments = await tx
    .select({ assignmentId: visits.assignmentId })
    .from(visits)
    .where(and(inArray(visits.assignmentId, groupIds), eq(visits.status, "scheduled")));
  if (groupIds.some((id) => !appointments.some((visit) => visit.assignmentId === id)))
    throw new AppError(
      409,
      "VISIT_REQUIRED",
      "Schedule a service visit for each assigned technician before starting work.",
    );
  await tx
    .update(items)
    .set({ workStartedAt: now, workEstimateId: estimate.id, updatedAt: now })
    .where(and(eq(items.requestId, request.id), inArray(items.id, ids)));
  snapshot.selected = snapshot.selected.map((item) =>
    ids.includes(item.id) ? { ...item, workStartedAt: now, workEstimateId: estimate.id } : item,
  );
  return {
    status: workProgress(snapshot, request.status),
    technicianIds,
    itemIds: ids,
    estimateId: estimate.id,
  };
}
export async function publishSummary(
  tx: RequestTransaction,
  report: typeof reports.$inferSelect,
  summary: string | undefined,
  sharedIds: string[],
) {
  if (!summary?.trim())
    throw new AppError(
      400,
      "COMPLETION_SUMMARY_REQUIRED",
      "Write a completion summary to share with the customer.",
    );
  const attachments = await tx
    .select({ id: files.id })
    .from(files)
    .where(eq(files.reportId, report.id));
  if (!distinct(sharedIds) || sharedIds.some((id) => !attachments.some((file) => file.id === id)))
    throw new AppError(
      400,
      "INVALID_SHARED_EVIDENCE",
      "Choose photos or videos from this completion report.",
    );
  await tx.update(reports).set({ customerSummary: summary }).where(eq(reports.id, report.id));
  if (attachments.length) {
    await tx.update(files).set({ customerVisible: false }).where(eq(files.reportId, report.id));
    if (sharedIds.length)
      await tx
        .update(files)
        .set({ customerVisible: true })
        .where(and(eq(files.reportId, report.id), inArray(files.id, sharedIds)));
  }
}
export async function shareCompletion(
  tx: RequestTransaction,
  principal: Principal,
  request: RequestRow,
  input: Extract<WorkCommand, { action: "completion_share" }>,
  now: Date,
) {
  workRole(principal, ["staff"]);
  const snapshot = await workSnapshot(tx, request.id, request);
  requireApprovedEstimate(snapshot);
  const [report] = await tx
    .select()
    .from(reports)
    .where(and(eq(reports.id, input.id), eq(reports.requestId, request.id)))
    .for("update");
  if (
    !report ||
    report.kind !== "completion" ||
    report.status !== "accepted" ||
    report.version !== input.expectedVersion ||
    report.customerSummary ||
    report.estimateId !== snapshot.published?.id ||
    !snapshot.completion.some((row) => row.report.id === report.id)
  )
    throw workChanged();
  await publishSummary(tx, report, input.customerSummary, input.sharedAttachmentIds);
  await tx
    .update(reports)
    .set({ version: report.version + 1, updatedAt: now })
    .where(eq(reports.id, report.id));
  snapshot.completion = snapshot.completion.map((row) =>
    row.report.id === report.id
      ? { ...row, report: { ...row.report, customerSummary: input.customerSummary } }
      : row,
  );
  return { status: workProgress(snapshot, request.status), assignmentId: report.assignmentId };
}
export async function respondToCompletion(
  tx: RequestTransaction,
  principal: Principal,
  request: RequestRow,
  input: Extract<WorkCommand, { action: "completion_respond" }>,
  now: Date,
) {
  workRole(principal, ["customer"]);
  const snapshot = await workSnapshot(tx, request.id, request);
  requireApprovedEstimate(snapshot);
  const [report] = await tx
    .select()
    .from(reports)
    .where(and(eq(reports.id, input.id), eq(reports.requestId, request.id)))
    .for("share");
  if (
    !report ||
    report.kind !== "completion" ||
    report.status !== "accepted" ||
    report.outcome !== "completed" ||
    report.version !== input.expectedVersion ||
    report.estimateId !== snapshot.published?.id ||
    !report.customerSummary
  )
    throw workChanged();
  if (
    !distinct(input.requestItemIds) ||
    input.requestItemIds.some(
      (id) => completionFor(snapshot, id)?.id !== report.id || !!responseFor(snapshot, id),
    )
  )
    throw new AppError(
      409,
      "COMPLETION_CHANGED",
      "Choose services awaiting your response on this completion summary.",
    );
  if (input.decision === "issue_reported" && !input.note.trim())
    throw new AppError(
      400,
      "ISSUE_DETAILS_REQUIRED",
      "Describe what needs attention so our team can follow up.",
    );
  const values = input.requestItemIds.map((requestItemId) => ({
    requestId: request.id,
    reportId: report.id,
    requestItemId,
    customerId: principal.user.id,
    decision: input.decision,
    note: input.note,
    createdAt: now,
  }));
  const saved = await tx.insert(responses).values(values).returning();
  snapshot.feedback.push(...saved);
  const group = snapshot.assignments.find((row) => row.id === report.assignmentId);
  return {
    status: workProgress(snapshot, request.status),
    assignmentId: report.assignmentId,
    technicianId: group?.technicianId,
  };
}
