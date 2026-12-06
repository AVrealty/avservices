import { and, desc, eq, ne } from "drizzle-orm";
import {
  serviceEstimates as estimates,
  serviceEstimateItems as items,
  serviceEstimateParts as parts,
} from "../../db/schema/index.js";
import type { RequestTransaction } from "../requests/requests.policy.js";
import type { Principal } from "../auth/auth.types.js";
import type { RequestRow } from "../requests/requests.types.js";
import type { WorkCommand } from "./work.validation.js";
import {
  acceptedCoverage,
  inspectionHash,
  workSnapshot,
  type WorkSnapshot,
  workHasStarted,
} from "./work.snapshot.js";
import { workChanged, workRole } from "./work.policy.js";
import { AppError } from "../../middleware/errors.js";

export function estimateTotal(lines: { quantity: number; unitCents: number }[]) {
  const total = lines.reduce((sum, line) => sum + line.quantity * line.unitCents, 0);
  if (!Number.isSafeInteger(total) || total < 0 || total > 100000000)
    throw new AppError(
      400,
      "INVALID_ESTIMATE_TOTAL",
      "The estimate total exceeds the supported amount.",
    );
  return total;
}
export function requireApprovedEstimate(snapshot: WorkSnapshot) {
  if (
    snapshot.published?.status !== "accepted" ||
    !acceptedCoverage(snapshot, "inspection") ||
    snapshot.published.inspectionHash !== inspectionHash(snapshot)
  )
    throw workChanged();
  return snapshot.published;
}
export async function saveEstimate(
  tx: RequestTransaction,
  principal: Principal,
  request: RequestRow,
  input: Extract<WorkCommand, { action: "estimate_save" }>,
  now: Date,
) {
  workRole(principal, ["staff"]);
  if (
    [
      "repair_in_progress",
      "completion_review",
      "awaiting_customer_confirmation",
      "completion_issue_reported",
      "ready_to_close",
      "closed",
      "submitted",
    ].includes(request.status)
  )
    throw workChanged();
  const snapshot = await workSnapshot(tx, request.id, request);
  if (workHasStarted(snapshot)) throw workChanged();
  if (
    input.parts.some(
      (part) =>
        part.requestItemId && !snapshot.selected.some((item) => item.id === part.requestItemId),
    )
  )
    throw new AppError(
      400,
      "INVALID_PART_SERVICE",
      "Link required parts to a selected service or choose all services.",
    );
  if (!acceptedCoverage(snapshot, "inspection"))
    throw new AppError(
      409,
      "INSPECTIONS_REQUIRED",
      "Accept inspection reports for services that require an inspection before preparing the estimate.",
    );
  const values = {
    scope: input.scope,
    notes: input.notes,
    totalCents: estimateTotal(input.items),
    inspectionHash: inspectionHash(snapshot),
    updatedAt: now,
  };
  let estimate: typeof estimates.$inferSelect;
  if (input.id) {
    const [draft] = await tx
      .select()
      .from(estimates)
      .where(and(eq(estimates.id, input.id), eq(estimates.requestId, request.id)))
      .for("update");
    if (!draft || draft.status !== "draft" || draft.version !== input.expectedVersion)
      throw workChanged();
    [estimate] = await tx
      .update(estimates)
      .set({ ...values, version: draft.version + 1 })
      .where(eq(estimates.id, draft.id))
      .returning();
    await tx.delete(items).where(eq(items.estimateId, draft.id));
    await tx.delete(parts).where(eq(parts.estimateId, draft.id));
  } else {
    if (snapshot.draft)
      throw new AppError(
        409,
        "ESTIMATE_DRAFT_EXISTS",
        "Open the existing estimate draft before creating another revision.",
      );
    const [latest] = await tx
      .select({ revision: estimates.revision })
      .from(estimates)
      .where(eq(estimates.requestId, request.id))
      .orderBy(desc(estimates.revision))
      .limit(1);
    [estimate] = await tx
      .insert(estimates)
      .values({
        ...values,
        requestId: request.id,
        revision: (latest?.revision ?? 0) + 1,
        createdBy: principal.user.id,
        createdAt: now,
      })
      .returning();
  }
  await tx
    .insert(items)
    .values(input.items.map((line, position) => ({ ...line, estimateId: estimate.id, position })));
  if (input.parts.length)
    await tx
      .insert(parts)
      .values(
        input.parts.map((part, position) => ({ ...part, estimateId: estimate.id, position })),
      );
  return estimate;
}
export async function sendEstimate(
  tx: RequestTransaction,
  principal: Principal,
  request: RequestRow,
  input: Extract<WorkCommand, { action: "estimate_send" }>,
  now: Date,
) {
  workRole(principal, ["staff"]);
  if (
    [
      "repair_in_progress",
      "completion_review",
      "awaiting_customer_confirmation",
      "completion_issue_reported",
      "ready_to_close",
      "closed",
      "submitted",
    ].includes(request.status)
  )
    throw workChanged();
  const snapshot = await workSnapshot(tx, request.id, request),
    draft = snapshot.draft;
  if (
    workHasStarted(snapshot) ||
    !draft ||
    draft.id !== input.id ||
    draft.version !== input.expectedVersion ||
    !acceptedCoverage(snapshot, "inspection") ||
    draft.inspectionHash !== inspectionHash(snapshot)
  )
    throw workChanged();
  const lines = await tx.select().from(items).where(eq(items.estimateId, draft.id));
  if (!lines.length || estimateTotal(lines) !== draft.totalCents)
    throw new AppError(409, "INVALID_ESTIMATE", "Review the estimate items before sending it.");
  await tx
    .update(estimates)
    .set({ status: "superseded", updatedAt: now })
    .where(
      and(
        eq(estimates.requestId, request.id),
        ne(estimates.status, "draft"),
        ne(estimates.status, "superseded"),
      ),
    );
  await tx
    .update(estimates)
    .set({ status: "sent", sentAt: now, version: draft.version + 1, updatedAt: now })
    .where(eq(estimates.id, draft.id));
  return draft;
}
export async function decideEstimate(
  tx: RequestTransaction,
  principal: Principal,
  request: RequestRow,
  input: Extract<WorkCommand, { action: "estimate_decide" }>,
  now: Date,
) {
  workRole(principal, ["customer"]);
  const snapshot = await workSnapshot(tx, request.id, request),
    estimate = snapshot.published;
  if (
    !estimate ||
    estimate.id !== input.id ||
    estimate.version !== input.expectedVersion ||
    estimate.status !== "sent" ||
    request.status !== "awaiting_approval" ||
    estimate.inspectionHash !== inspectionHash(snapshot) ||
    !acceptedCoverage(snapshot, "inspection")
  )
    throw workChanged();
  if (input.decision === "changes_requested" && !input.note)
    throw new AppError(
      400,
      "REVISION_NOTE_REQUIRED",
      "Describe the changes you would like to the estimate.",
    );
  await tx
    .update(estimates)
    .set({
      status: input.decision === "accept" ? "accepted" : "changes_requested",
      decidedAt: now,
      decisionNote: input.note,
      version: estimate.version + 1,
      updatedAt: now,
    })
    .where(eq(estimates.id, estimate.id));
  const required = await tx
    .select({ id: parts.id })
    .from(parts)
    .where(eq(parts.estimateId, estimate.id))
    .limit(1);
  return {
    estimate,
    status:
      input.decision === "changes_requested"
        ? ("estimate_changes_requested" as const)
        : required.length
          ? ("awaiting_parts" as const)
          : ("ready_for_repair" as const),
  };
}
