import { and, asc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { inspectionDateSql, serviceDate } from "./inspection-date.js";
import {
  users,
  technicianProfiles,
  serviceAssignments as assignments,
  serviceAssignmentItems as scopes,
  serviceAppointments as appointments,
  serviceRequestItems as items,
} from "../../db/schema/index.js";
import { AppError } from "../../middleware/errors.js";
import { lockRequestActor, type RequestTransaction } from "../requests/requests.policy.js";
import type { Principal } from "../auth/auth.types.js";

export const changed = () =>
  new AppError(
    409,
    "SERVICE_CHANGED",
    "This request changed. Refresh its details before continuing.",
  );
export async function lockStaffAndTechnicians(
  tx: RequestTransaction,
  principal: Principal,
  technicianIds: string[],
  now: Date,
) {
  const ids = [...new Set([principal.user.id, ...technicianIds])].sort();
  const records = await tx
    .select()
    .from(users)
    .where(inArray(users.id, ids))
    .orderBy(asc(users.id))
    .for("update");
  await lockRequestActor(tx, principal, "staff", now);
  const profiles = technicianIds.length
    ? await tx
        .select()
        .from(technicianProfiles)
        .where(inArray(technicianProfiles.userId, [...new Set(technicianIds)].sort()))
        .orderBy(asc(technicianProfiles.userId))
        .for("share")
    : [];
  return { records, profiles };
}
export function assertEligible(
  locked: Awaited<ReturnType<typeof lockStaffAndTechnicians>>,
  id: string,
) {
  const user = locked.records.find((user) => user.id === id);
  if (
    !user ||
    user.role !== "technician" ||
    user.accountStatus !== "active" ||
    !locked.profiles.some((profile) => profile.userId === id && profile.status === "verified")
  )
    throw new AppError(409, "TECHNICIAN_UNAVAILABLE", "Choose an active, verified technician.");
  return user;
}
export async function activeGroup(
  tx: RequestTransaction,
  requestId: string,
  technicianId: string,
  staffId: string,
  now: Date,
) {
  const [existing] = await tx
    .select()
    .from(assignments)
    .where(
      and(
        eq(assignments.requestId, requestId),
        eq(assignments.technicianId, technicianId),
        eq(assignments.status, "active"),
      ),
    )
    .for("update");
  if (existing) return { ...existing, newlyCreated: false };
  const [saved] = await tx
    .insert(assignments)
    .values({ requestId, technicianId, assignedBy: staffId, createdAt: now, updatedAt: now })
    .returning();
  return { ...saved, newlyCreated: true };
}
export async function bumpGroup(tx: RequestTransaction, id: string, staffId: string, now: Date) {
  const [row] = await tx.select().from(assignments).where(eq(assignments.id, id)).for("update");
  const [remaining] = await tx
    .select({ id: scopes.id })
    .from(scopes)
    .where(and(eq(scopes.assignmentId, id), isNull(scopes.releasedAt)))
    .limit(1);
  const ended = !remaining;
  await tx
    .update(assignments)
    .set({
      version: row.version + 1,
      updatedAt: now,
      ...(ended ? { status: "ended" as const, endedAt: now, endedBy: staffId } : {}),
    })
    .where(eq(assignments.id, id));
  const cancelled = ended
    ? await tx
        .update(appointments)
        .set({
          status: "cancelled",
          cancelledAt: now,
          updatedAt: now,
          updatedBy: staffId,
          version: sql`${appointments.version} + 1`,
        })
        .where(
          and(
            eq(appointments.assignmentId, id),
            eq(appointments.status, "scheduled"),
            gte(inspectionDateSql, serviceDate(now)),
          ),
        )
        .returning({ id: appointments.id })
    : [];
  return { ended, cancelled: cancelled.length };
}
export async function requestProgress(tx: RequestTransaction, requestId: string) {
  const selected = await tx
    .select({ id: items.id, inspectionRequired: items.inspectionRequired })
    .from(items)
    .where(eq(items.requestId, requestId));
  if (selected.length && selected.every((item) => item.inspectionRequired === false))
    return "ready_for_estimate" as const;
  const coverage = await tx
    .select({ itemId: scopes.requestItemId, assignmentId: scopes.assignmentId })
    .from(scopes)
    .innerJoin(assignments, eq(assignments.id, scopes.assignmentId))
    .where(
      and(
        eq(scopes.requestId, requestId),
        isNull(scopes.releasedAt),
        eq(assignments.status, "active"),
      ),
    );
  if (!selected.length || new Set(coverage.map((row) => row.itemId)).size !== selected.length)
    return "under_review" as const;
  const groupIds = [...new Set(coverage.map((row) => row.assignmentId))];
  const visits = await tx
    .select({ assignmentId: appointments.assignmentId })
    .from(appointments)
    .where(and(inArray(appointments.assignmentId, groupIds), eq(appointments.status, "scheduled")));
  return new Set(visits.map((row) => row.assignmentId)).size === groupIds.length
    ? ("inspection_scheduled" as const)
    : ("assigned" as const);
}
