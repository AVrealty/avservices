import { eq, sql } from "drizzle-orm";
import {
  serviceAssignments as assignments,
  serviceAssignmentItems as scopes,
  serviceRequests as requests,
  users,
  technicianProfiles,
} from "../../db/schema/index.js";
import type { Principal } from "../auth/auth.types.js";
import { requestRole } from "../requests/requests.policy.js";
import { AppError } from "../../middleware/errors.js";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

export function requireTechnician(principal: Principal) {
  if (
    principal.user.role !== "technician" ||
    principal.user.accountStatus !== "active" ||
    principal.technicianStatus !== "verified" ||
    principal.passwordChangeOnly ||
    principal.mustChangePassword
  )
    throw new AppError(403, "FORBIDDEN", "Assigned services are not available for your account.");
}
export function requestReadRole(principal: Principal) {
  if (principal.user.role === "technician") requireTechnician(principal);
  else requestRole(principal, "reader");
}
export function technicianRequestScope(userId: string) {
  return sql`exists (select 1 from ${assignments} inner join ${scopes} on ${scopes.assignmentId} = ${assignments.id}
    inner join ${users} on ${users.id} = ${assignments.technicianId}
    inner join ${technicianProfiles} on ${technicianProfiles.userId} = ${users.id}
    where ${assignments.requestId} = ${requests.id} and ${assignments.technicianId} = ${userId} and ${assignments.status} = 'active' and ${scopes.releasedAt} is null
    and ${users.role} = 'technician' and ${users.accountStatus} = 'active' and ${technicianProfiles.status} = 'verified')`;
}
export function requestScope(principal: Principal) {
  if (principal.user.role === "customer") return eq(requests.customerId, principal.user.id);
  if (principal.user.role === "technician") return technicianRequestScope(principal.user.id);
  return undefined;
}
export function technicianItemScope(userId: string, itemId: AnyPgColumn) {
  return sql`exists (select 1 from ${scopes} inner join ${assignments} on ${assignments.id} = ${scopes.assignmentId}
    where ${scopes.requestItemId} = ${itemId} and ${scopes.releasedAt} is null and ${assignments.technicianId} = ${userId} and ${assignments.status} = 'active')`;
}
