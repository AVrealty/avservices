import { and, eq, isNull } from "drizzle-orm";
import {
  serviceRequests,
  serviceAssignments,
  serviceAssignmentItems,
} from "../../db/schema/index.js";
import type { Principal } from "../auth/auth.types.js";
import { lockRequestActor, type RequestTransaction } from "../requests/requests.policy.js";
import { requestReadRole, requestScope } from "../assignments/assignments.scope.js";
import { AppError } from "../../middleware/errors.js";

export const workChanged = () =>
  new AppError(
    409,
    "SERVICE_CHANGED",
    "This request changed. Refresh its details before continuing.",
  );
export function workRole(principal: Principal, roles: string[]) {
  if (!roles.includes(principal.user.role))
    throw new AppError(403, "FORBIDDEN", "This action is not available for your role.");
  requestReadRole(principal);
}
export async function lockWorkRequest(
  tx: RequestTransaction,
  principal: Principal,
  id: string,
  now: Date,
) {
  workRole(principal, ["staff", "customer", "technician"]);
  await lockRequestActor(
    tx,
    principal,
    principal.user.role as "staff" | "customer" | "technician",
    now,
  );
  const [request] = await tx
    .select()
    .from(serviceRequests)
    .where(and(eq(serviceRequests.id, id), requestScope(principal)))
    .for("update");
  if (!request) throw new AppError(404, "REQUEST_NOT_FOUND", "This request is not available.");
  return request;
}
export async function lockOwnAssignment(
  tx: RequestTransaction,
  principal: Principal,
  requestId: string,
  id: string,
) {
  const [group] = await tx
    .select()
    .from(serviceAssignments)
    .where(and(eq(serviceAssignments.id, id), eq(serviceAssignments.requestId, requestId)))
    .for("update");
  if (
    !group ||
    group.status !== "active" ||
    (principal.user.role === "technician" && group.technicianId !== principal.user.id)
  )
    throw new AppError(404, "ASSIGNMENT_NOT_FOUND", "This assignment is not available.");
  const scope = await tx
    .select()
    .from(serviceAssignmentItems)
    .where(
      and(eq(serviceAssignmentItems.assignmentId, id), isNull(serviceAssignmentItems.releasedAt)),
    )
    .for("update");
  if (!scope.length) throw workChanged();
  return { group, itemIds: scope.map((row) => row.requestItemId).sort() };
}
export async function retryTransaction<T>(run: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await run();
    } catch (error) {
      const detail = error as { code?: string; cause?: { code?: string } };
      if (attempt >= 2 || !["40P01", "40001"].includes(detail.cause?.code ?? detail.code ?? ""))
        throw error;
    }
  }
}
