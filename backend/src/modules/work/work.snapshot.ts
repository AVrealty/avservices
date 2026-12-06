import { and, asc, desc, eq, inArray, isNull, ne } from "drizzle-orm";
import type { Database } from "../../db/index.js";
import {
  serviceAssignments as groups,
  serviceAssignmentItems as scopes,
  serviceReports as reports,
  serviceReportItems as reportItems,
  serviceEstimates as estimates,
  serviceEstimateParts as estimateParts,
  serviceRequestItems,
  serviceCompletionResponses as responses,
  users,
  technicianProfiles,
} from "../../db/schema/index.js";
import type { RequestRow } from "../requests/requests.types.js";
import { hashCommand } from "./work.validation.js";

export async function workSnapshot(
  db: Pick<Database, "select" | "selectDistinctOn">,
  requestId: string,
  request?: Pick<RequestRow, "status">,
) {
  const assignments = await db
    .select({
      id: groups.id,
      technicianId: groups.technicianId,
      name: users.fullName,
      role: users.role,
      accountStatus: users.accountStatus,
      verification: technicianProfiles.status,
    })
    .from(groups)
    .innerJoin(users, eq(users.id, groups.technicianId))
    .leftJoin(technicianProfiles, eq(technicianProfiles.userId, users.id))
    .where(and(eq(groups.requestId, requestId), eq(groups.status, "active")))
    .orderBy(asc(groups.id));
  const items = await db
    .select()
    .from(scopes)
    .where(and(eq(scopes.requestId, requestId), isNull(scopes.releasedAt)));
  const selected = (
    await db
      .select({
        id: serviceRequestItems.id,
        inspectionRequired: serviceRequestItems.inspectionRequired,
        workStartedAt: serviceRequestItems.workStartedAt,
        workEstimateId: serviceRequestItems.workEstimateId,
      })
      .from(serviceRequestItems)
      .where(eq(serviceRequestItems.requestId, requestId))
      .orderBy(asc(serviceRequestItems.position), asc(serviceRequestItems.id))
  ).map((item) => ({
    ...item,
    inspectionRequired: item.inspectionRequired !== false,
    workStartedAt: item.workStartedAt ?? null,
    workEstimateId: item.workEstimateId ?? null,
  }));
  const latest = assignments.length
    ? await db
        .selectDistinctOn([reports.assignmentId, reports.kind])
        .from(reports)
        .where(
          inArray(
            reports.assignmentId,
            assignments.map((row) => row.id),
          ),
        )
        .orderBy(asc(reports.assignmentId), asc(reports.kind), desc(reports.revision))
    : [];
  const completion = latest.some((report) => report.kind === "completion")
    ? await db
        .selectDistinctOn([reportItems.requestItemId], {
          itemId: reportItems.requestItemId,
          report: reports,
        })
        .from(reportItems)
        .innerJoin(reports, eq(reports.id, reportItems.reportId))
        .innerJoin(
          scopes,
          and(
            eq(scopes.requestItemId, reportItems.requestItemId),
            eq(scopes.assignmentId, reports.assignmentId),
            isNull(scopes.releasedAt),
          ),
        )
        .where(
          and(
            eq(reports.requestId, requestId),
            eq(reportItems.requestId, requestId),
            eq(reports.kind, "completion"),
            inArray(
              reports.assignmentId,
              assignments.map((row) => row.id),
            ),
          ),
        )
        .orderBy(asc(reportItems.requestItemId), desc(reports.revision))
    : [];
  const reportIds = [
    ...new Set([...latest.map((row) => row.id), ...completion.map((row) => row.report.id)]),
  ];
  const coverage = reportIds.length
    ? await db.select().from(reportItems).where(inArray(reportItems.reportId, reportIds))
    : [];
  const [published] = await db
    .select()
    .from(estimates)
    .where(and(eq(estimates.requestId, requestId), ne(estimates.status, "draft")))
    .orderBy(desc(estimates.revision))
    .limit(1);
  const [draft] = await db
    .select()
    .from(estimates)
    .where(and(eq(estimates.requestId, requestId), eq(estimates.status, "draft")))
    .limit(1);
  const parts =
    published?.status === "accepted"
      ? await db
          .select()
          .from(estimateParts)
          .where(eq(estimateParts.estimateId, published.id))
          .orderBy(asc(estimateParts.position))
      : [];
  const feedback = completion.length
    ? await db
        .select()
        .from(responses)
        .where(
          and(
            eq(responses.requestId, requestId),
            inArray(responses.reportId, [...new Set(completion.map((row) => row.report.id))]),
          ),
        )
        .orderBy(desc(responses.createdAt), desc(responses.id))
    : [];
  // Earlier versions stored a global work/parts transition rather than item markers.
  const oldWorkStates = [
    "repair_in_progress",
    "completion_review",
    "awaiting_customer_confirmation",
    "completion_issue_reported",
    "ready_to_close",
    "closed",
  ];
  const untracked = !selected.some((item) => item.workStartedAt);
  const legacyStarted = untracked && oldWorkStates.includes(request?.status ?? "");
  const legacyPartsReady =
    untracked && ["ready_for_repair", ...oldWorkStates].includes(request?.status ?? "");
  return {
    assignments,
    items,
    selected,
    latest,
    completion,
    coverage,
    parts,
    feedback,
    legacyStarted,
    legacyPartsReady,
    published: published as typeof estimates.$inferSelect | undefined,
    draft: draft as typeof estimates.$inferSelect | undefined,
  };
}
export type WorkSnapshot = Awaited<ReturnType<typeof workSnapshot>>;
export function reportCovers(snapshot: WorkSnapshot, report: typeof reports.$inferSelect) {
  const current = snapshot.items
    .filter(
      (row) =>
        row.assignmentId === report.assignmentId &&
        (report.kind === "completion" ||
          snapshot.selected.find((item) => item.id === row.requestItemId)?.inspectionRequired !==
            false),
    )
    .map((row) => row.requestItemId)
    .sort();
  const covered = snapshot.coverage
    .filter((row) => row.reportId === report.id)
    .map((row) => row.requestItemId)
    .sort();
  return (
    covered.length > 0 &&
    (report.kind === "inspection"
      ? current.length > 0 && current.every((id) => covered.includes(id))
      : covered.every((id) => current.includes(id)))
  );
}
export function completionFor(snapshot: WorkSnapshot, itemId: string) {
  return snapshot.completion.find((row) => row.itemId === itemId)?.report;
}
export function responseFor(snapshot: WorkSnapshot, itemId: string) {
  const report = completionFor(snapshot, itemId);
  return snapshot.feedback.find(
    (row) => row.requestItemId === itemId && row.reportId === report?.id,
  );
}
export function acceptedCoverage(snapshot: WorkSnapshot, kind: "inspection" | "completion") {
  if (!snapshot.selected.length) return false;
  if (kind === "inspection")
    return snapshot.selected
      .filter((item) => item.inspectionRequired !== false)
      .every((item) => {
        const scope = snapshot.items.find((row) => row.requestItemId === item.id),
          group = snapshot.assignments.find((row) => row.id === scope?.assignmentId);
        const report = snapshot.latest.find(
          (row) => row.assignmentId === group?.id && row.kind === "inspection",
        );
        return (
          !!group &&
          !!report &&
          report.status === "accepted" &&
          report.outcome === "completed" &&
          reportCovers(snapshot, report)
        );
      });
  return snapshot.selected.every((item) => {
    const report = completionFor(snapshot, item.id);
    return (
      report?.status === "accepted" &&
      report.outcome === "completed" &&
      report.estimateId === snapshot.published?.id &&
      reportCovers(snapshot, report)
    );
  });
}

export function inspectionReadyFor(snapshot: WorkSnapshot, itemId: string) {
  const item = snapshot.selected.find((row) => row.id === itemId);
  if (!item) return false;
  if (!item.inspectionRequired) return true;
  const scope = snapshot.items.find((row) => row.requestItemId === itemId);
  const report = snapshot.latest.find(
    (row) => row.assignmentId === scope?.assignmentId && row.kind === "inspection",
  );
  return (
    !!report &&
    report.status === "accepted" &&
    report.outcome === "completed" &&
    reportCovers(snapshot, report)
  );
}
export function customerConfirmed(snapshot: WorkSnapshot) {
  return (
    acceptedCoverage(snapshot, "completion") &&
    snapshot.selected.every(
      (item) =>
        !!completionFor(snapshot, item.id)?.customerSummary &&
        responseFor(snapshot, item.id)?.decision === "confirmed",
    )
  );
}
export function inspectionHash(snapshot: WorkSnapshot) {
  const legacy = snapshot.selected.every((item) => item.inspectionRequired !== false);
  const groupsForHash = snapshot.assignments
    .map((group) => ({
      assignmentId: group.id,
      reportId: snapshot.latest.find(
        (row) => row.assignmentId === group.id && row.kind === "inspection",
      )?.id,
      items: snapshot.items
        .filter(
          (row) =>
            row.assignmentId === group.id &&
            (legacy ||
              snapshot.selected.find((item) => item.id === row.requestItemId)
                ?.inspectionRequired !== false),
        )
        .map((row) => row.requestItemId)
        .sort(),
    }))
    .filter((group) => legacy || group.items.length);
  // Retain existing published fingerprints when all services still require inspection.
  return hashCommand(
    legacy
      ? groupsForHash
      : {
          plan: snapshot.selected
            .map((item) => ({ id: item.id, inspectionRequired: item.inspectionRequired }))
            .sort((a, b) => a.id.localeCompare(b.id)),
          inspections: groupsForHash,
        },
  );
}
export function serviceStarted(snapshot: WorkSnapshot, itemId: string) {
  const item = snapshot.selected.find((row) => row.id === itemId);
  return (
    !!item &&
    (snapshot.legacyStarted ||
      (!!item.workStartedAt && item.workEstimateId === snapshot.published?.id))
  );
}
export function servicePartsReady(snapshot: WorkSnapshot, itemId: string) {
  return snapshot.parts
    .filter((part) => !part.requestItemId || part.requestItemId === itemId)
    .every((part) => !!part.readyAt || snapshot.legacyPartsReady);
}
export function workHasStarted(snapshot: WorkSnapshot) {
  return snapshot.legacyStarted || snapshot.selected.some((item) => !!item.workStartedAt);
}
export function workProgress(
  snapshot: WorkSnapshot,
  fallback: RequestRow["status"],
): RequestRow["status"] {
  if (fallback === "closed") return fallback;
  if (snapshot.published?.status === "accepted") {
    if (customerConfirmed(snapshot)) return "ready_to_close";
    if (
      snapshot.selected.some(
        (item) => responseFor(snapshot, item.id)?.decision === "issue_reported",
      )
    )
      return "completion_issue_reported";
    if (snapshot.completion.some((row) => row.report.status === "submitted"))
      return "completion_review";
    if (
      snapshot.completion.some(
        (row) =>
          row.report.status === "accepted" &&
          row.report.customerSummary &&
          !responseFor(snapshot, row.itemId),
      )
    )
      return "awaiting_customer_confirmation";
    if (workHasStarted(snapshot)) return "repair_in_progress";
    return snapshot.parts.every((part) => !!part.readyAt || snapshot.legacyPartsReady)
      ? "ready_for_repair"
      : "awaiting_parts";
  }
  if (snapshot.published?.status === "sent") return "awaiting_approval";
  if (snapshot.published?.status === "changes_requested") return "estimate_changes_requested";
  return fallback === "submitted"
    ? fallback
    : acceptedCoverage(snapshot, "inspection")
      ? "ready_for_estimate"
      : fallback;
}
