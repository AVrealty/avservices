import { and, asc, desc, eq, inArray } from "drizzle-orm";
import {
  serviceReports as reports,
  serviceReportItems as reportItems,
  serviceReportAttachments as attachments,
  serviceAppointments,
  serviceEstimates,
  mediaUploadIntents as intents,
  mediaAssets,
} from "../../db/schema/index.js";
import type { Principal } from "../auth/auth.types.js";
import type { RequestTransaction } from "../requests/requests.policy.js";
import type { RequestRow } from "../requests/requests.types.js";
import type { WorkCommand } from "./work.validation.js";
import { lockOwnAssignment, workChanged, workRole } from "./work.policy.js";
import {
  reportCovers,
  workSnapshot,
  serviceStarted,
  completionFor,
  responseFor,
  workProgress,
} from "./work.snapshot.js";
import { requireApprovedEstimate } from "./work.estimates.js";
import { publishSummary } from "./work.services.js";
import { serviceDate } from "../assignments/inspection-date.js";
import { AppError } from "../../middleware/errors.js";
import { requestLimits } from "../requests/requests.validation.js";

async function saveAttachments(
  tx: RequestTransaction,
  principal: Principal,
  report: typeof reports.$inferSelect,
  ids: string[],
  now: Date,
) {
  if (new Set(ids).size !== ids.length)
    throw new AppError(400, "INVALID_UPLOAD", "Choose each attachment once.");
  const old = await tx.select().from(attachments).where(eq(attachments.reportId, report.id));
  const uploads = ids.length
    ? await tx
        .select()
        .from(intents)
        .where(inArray(intents.id, ids))
        .orderBy(asc(intents.id))
        .for("update")
    : [];
  if (uploads.length !== ids.length)
    throw new AppError(400, "INVALID_UPLOAD", "An attachment is no longer available.");
  let bytes = 0;
  for (const upload of uploads) {
    const already = old.some((row) => row.mediaAssetId === upload.mediaAssetId);
    if (
      upload.uploadedBy !== principal.user.id ||
      upload.purpose !== "report" ||
      upload.assignmentId !== report.assignmentId ||
      upload.draftKey !== report.id ||
      !upload.mediaAssetId ||
      (!already && (upload.state !== "ready" || upload.expiresAt <= now)) ||
      (already && upload.state !== "attached")
    )
      throw new AppError(
        400,
        "INVALID_UPLOAD",
        "An attachment does not belong to this report draft.",
      );
    const [asset] = await tx
      .select()
      .from(mediaAssets)
      .where(eq(mediaAssets.id, upload.mediaAssetId))
      .for("share");
    if (
      !asset ||
      asset.status !== "ready" ||
      asset.uploadedBy !== principal.user.id ||
      asset.deliveryType !== "authenticated" ||
      asset.publicId !== upload.publicId ||
      Number(asset.sizeBytes) !== upload.declaredSizeBytes ||
      asset.mimeType !== upload.declaredMimeType ||
      asset.resourceType !== upload.resourceType ||
      Number(asset.sizeBytes) >
        (asset.resourceType === "image" ? requestLimits.imageBytes : requestLimits.videoBytes)
    )
      throw new AppError(400, "INVALID_UPLOAD", "An attachment could not be validated.");
    bytes += Number(asset.sizeBytes);
  }
  if (bytes > requestLimits.totalBytes)
    throw new AppError(400, "UPLOAD_LIMIT", "Report attachments may total up to 1.2 GB.");
  const removed = old.filter(
    (row) => !uploads.some((upload) => upload.mediaAssetId === row.mediaAssetId),
  );
  if (old.length) await tx.delete(attachments).where(eq(attachments.reportId, report.id));
  if (removed.length) {
    await tx
      .update(intents)
      .set({ state: "pending_cleanup", updatedAt: now })
      .where(
        inArray(
          intents.mediaAssetId,
          removed.map((row) => row.mediaAssetId),
        ),
      );
  }
  for (let position = 0; position < ids.length; position++) {
    const upload = uploads.find((row) => row.id === ids[position])!;
    const previous = old.find((row) => row.mediaAssetId === upload.mediaAssetId);
    await tx.insert(attachments).values({
      id: previous?.id,
      reportId: report.id,
      mediaAssetId: upload.mediaAssetId!,
      filename: upload.originalFilename,
      position,
      createdAt: previous?.createdAt ?? now,
    });
    if (!previous) {
      await tx
        .update(intents)
        .set({ state: "attached", updatedAt: now })
        .where(eq(intents.id, upload.id));
    }
  }
}

export async function saveReport(
  tx: RequestTransaction,
  principal: Principal,
  request: RequestRow,
  input: Extract<WorkCommand, { action: "report_save" }>,
  now: Date,
) {
  workRole(principal, ["technician"]);
  const { group, itemIds: assignedIds } = await lockOwnAssignment(
    tx,
    principal,
    request.id,
    input.assignmentId,
  );
  if (input.actualDate > serviceDate(now))
    throw new AppError(400, "FUTURE_REPORT", "The actual visit date cannot be in the future.");
  if (
    input.kind === "inspection" &&
    !["assigned", "inspection_scheduled", "inspection_review", "ready_for_estimate"].includes(
      request.status,
    )
  )
    throw workChanged();
  const snapshot = await workSnapshot(tx, request.id, request);
  const requiredIds = assignedIds.filter(
    (id) => snapshot.selected.find((item) => item.id === id)?.inspectionRequired !== false,
  );
  const completableIds = assignedIds.filter(
    (id) =>
      serviceStarted(snapshot, id) &&
      (completionFor(snapshot, id)?.status !== "accepted" ||
        responseFor(snapshot, id)?.decision === "issue_reported"),
  );
  const itemIds = (
    input.requestItemIds ?? (input.kind === "inspection" ? requiredIds : completableIds)
  )
    .slice()
    .sort();
  if (
    !itemIds.length ||
    new Set(itemIds).size !== itemIds.length ||
    itemIds.some((id) => !assignedIds.includes(id)) ||
    (input.kind === "inspection" && itemIds.join() !== requiredIds.slice().sort().join())
  )
    throw new AppError(
      400,
      "INVALID_REPORT_SERVICES",
      "Choose eligible services from your current assignment.",
    );
  if (input.kind === "completion" && itemIds.some((id) => !serviceStarted(snapshot, id)))
    throw new AppError(
      409,
      "REPAIR_NOT_STARTED",
      "Staff must start the approved service before a completion report can be submitted.",
    );
  if (
    input.kind === "completion" &&
    itemIds.some(
      (id) =>
        completionFor(snapshot, id)?.status === "accepted" &&
        responseFor(snapshot, id)?.decision !== "issue_reported",
    )
  )
    throw workChanged();
  let estimateId: string | null = null;
  if (input.kind === "inspection") {
    if (!input.appointmentId)
      throw new AppError(
        400,
        "APPOINTMENT_REQUIRED",
        "Choose the inspection visit for this report.",
      );
    const [visit] = await tx
      .select()
      .from(serviceAppointments)
      .where(
        and(
          eq(serviceAppointments.id, input.appointmentId),
          eq(serviceAppointments.assignmentId, group.id),
          eq(serviceAppointments.status, "scheduled"),
        ),
      )
      .for("share");
    if (!visit)
      throw new AppError(
        400,
        "INVALID_APPOINTMENT",
        "Choose a current inspection visit for this assignment.",
      );
  } else {
    estimateId = requireApprovedEstimate(snapshot).id;
  }
  if (input.submit && !input.findings)
    throw new AppError(
      400,
      "FINDINGS_REQUIRED",
      "Describe the inspection findings or completed work.",
    );
  if (
    input.submit &&
    input.kind === "inspection" &&
    input.outcome === "completed" &&
    !input.recommendations
  )
    throw new AppError(400, "RECOMMENDATIONS_REQUIRED", "Describe the recommended work.");
  let report: typeof reports.$inferSelect;
  const values = {
    actualDate: input.actualDate,
    findings: input.findings,
    recommendations: input.recommendations,
    parts: input.parts,
    outcome: input.outcome,
    appointmentId: input.kind === "inspection" ? input.appointmentId! : null,
    estimateId,
    status: input.submit ? ("submitted" as const) : ("draft" as const),
    submittedAt: input.submit ? now : null,
    updatedAt: now,
  };
  if (input.id) {
    const [existing] = await tx
      .select()
      .from(reports)
      .where(
        and(
          eq(reports.id, input.id),
          eq(reports.assignmentId, group.id),
          eq(reports.authorId, principal.user.id),
          eq(reports.kind, input.kind),
        ),
      )
      .for("update");
    if (!existing || existing.status !== "draft" || existing.version !== input.expectedVersion)
      throw workChanged();
    const current = await tx
      .select()
      .from(reportItems)
      .where(eq(reportItems.reportId, existing.id));
    if (
      current
        .map((row) => row.requestItemId)
        .sort()
        .join() !== itemIds.join()
    ) {
      await tx.delete(reportItems).where(eq(reportItems.reportId, existing.id));
      await tx.insert(reportItems).values(
        itemIds.map((requestItemId) => ({
          requestId: request.id,
          reportId: existing.id,
          requestItemId,
        })),
      );
    }
    [report] = await tx
      .update(reports)
      .set({ ...values, version: existing.version + 1 })
      .where(eq(reports.id, existing.id))
      .returning();
  } else {
    const [latest] = await tx
      .select()
      .from(reports)
      .where(and(eq(reports.assignmentId, group.id), eq(reports.kind, input.kind)))
      .orderBy(desc(reports.revision))
      .limit(1);
    if (
      latest?.status === "draft" ||
      latest?.status === "submitted" ||
      (input.kind === "inspection" &&
        latest?.status === "accepted" &&
        reportCovers(snapshot, latest) &&
        (input.kind === "inspection" || latest.estimateId === estimateId))
    )
      throw new AppError(
        409,
        "REPORT_EXISTS",
        "Open the existing draft or wait for staff to review the submitted report.",
      );
    [report] = await tx
      .insert(reports)
      .values({
        ...values,
        requestId: request.id,
        assignmentId: group.id,
        authorId: principal.user.id,
        kind: input.kind,
        revision: (latest?.revision ?? 0) + 1,
        createdAt: now,
      })
      .returning();
    await tx.insert(reportItems).values(
      itemIds.map((requestItemId) => ({
        requestId: request.id,
        reportId: report.id,
        requestItemId,
      })),
    );
  }
  await saveAttachments(tx, principal, report, input.uploadIntentIds, now);
  snapshot.latest = snapshot.latest
    .filter((row) => row.assignmentId !== report.assignmentId || row.kind !== report.kind)
    .concat(report);
  snapshot.coverage = snapshot.coverage
    .filter((row) => row.reportId !== report.id)
    .concat(
      itemIds.map((requestItemId) => ({
        id: "",
        requestId: request.id,
        reportId: report.id,
        requestItemId,
      })),
    );
  if (report.kind === "completion")
    snapshot.completion = snapshot.completion
      .filter((row) => !itemIds.includes(row.itemId))
      .concat(itemIds.map((itemId) => ({ itemId, report })));
  return {
    report,
    status: input.submit
      ? workProgress(snapshot, input.kind === "inspection" ? "inspection_review" : request.status)
      : request.status,
    eventType: input.submit
      ? input.kind === "inspection"
        ? ("inspection_submitted" as const)
        : ("completion_submitted" as const)
      : ("report_draft_saved" as const),
    technicianId: group.technicianId,
  };
}

export async function reviewReport(
  tx: RequestTransaction,
  principal: Principal,
  request: RequestRow,
  input: Extract<WorkCommand, { action: "report_review" }>,
  now: Date,
) {
  workRole(principal, ["staff"]);
  const [report] = await tx
    .select()
    .from(reports)
    .where(and(eq(reports.id, input.id), eq(reports.requestId, request.id)))
    .for("update");
  if (!report || report.status !== "submitted" || report.version !== input.expectedVersion)
    throw workChanged();
  const { group } = await lockOwnAssignment(tx, principal, request.id, report.assignmentId);
  const snapshot = await workSnapshot(tx, request.id, request);
  if (
    (input.decision === "accept" && !reportCovers(snapshot, report)) ||
    (report.kind === "inspection"
      ? snapshot.latest.find(
          (row) => row.assignmentId === report.assignmentId && row.kind === report.kind,
        )?.id !== report.id
      : !snapshot.coverage.some((row) => row.reportId === report.id) ||
        snapshot.coverage
          .filter((row) => row.reportId === report.id)
          .some((row) => completionFor(snapshot, row.requestItemId)?.id !== report.id))
  )
    throw workChanged();
  if (
    report.kind === "inspection" &&
    !["assigned", "inspection_scheduled", "inspection_review", "ready_for_estimate"].includes(
      request.status,
    )
  )
    throw workChanged();
  if (
    report.kind === "completion" &&
    (report.estimateId !== snapshot.published?.id || snapshot.published?.status !== "accepted")
  )
    throw workChanged();
  if (input.decision === "accept" && report.outcome !== "completed")
    throw new AppError(
      400,
      "INCOMPLETE_VISIT",
      "A visit that could not be completed needs follow-up, not acceptance.",
    );
  if (input.decision === "changes_requested" && !input.note)
    throw new AppError(400, "REVIEW_NOTE_REQUIRED", "Explain what the technician needs to change.");
  if (report.kind === "completion" && input.decision === "accept")
    await publishSummary(tx, report, input.customerSummary, input.sharedAttachmentIds);
  await tx
    .update(reports)
    .set({
      status: input.decision === "accept" ? "accepted" : "changes_requested",
      reviewNote: input.note,
      reviewedAt: now,
      reviewedBy: principal.user.id,
      version: report.version + 1,
      updatedAt: now,
    })
    .where(eq(reports.id, report.id));
  const after = await workSnapshot(tx, request.id, request);
  return {
    report,
    technicianId: group.technicianId,
    status: workProgress(after, request.status),
    eventType:
      input.decision === "accept"
        ? ("report_accepted" as const)
        : ("report_changes_requested" as const),
  };
}
