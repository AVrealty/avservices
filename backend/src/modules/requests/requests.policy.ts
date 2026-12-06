import { AppError } from "../../middleware/errors.js";
import type { Principal } from "../auth/auth.types.js";
import type { Database } from "../../db/index.js";
import { and, eq, gt, isNull } from "drizzle-orm";
import { users, authSessions, authIdentities, technicianProfiles } from "../../db/schema/index.js";

export type RequestTransaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
export function requestRole(
  principal: Principal,
  mode: "customer" | "reader" | "staff" | "technician",
) {
  const roles = mode === "reader" ? ["customer", "staff", "admin"] : [mode];
  if (
    !roles.includes(principal.user.role) ||
    principal.user.accountStatus !== "active" ||
    principal.passwordChangeOnly ||
    principal.mustChangePassword
  )
    throw new AppError(403, "FORBIDDEN", "This action is not available for your account.");
}
export async function lockRequestActor(
  tx: RequestTransaction,
  principal: Principal,
  mode: "customer" | "staff" | "technician",
  now: Date,
) {
  const [user] = await tx.select().from(users).where(eq(users.id, principal.user.id)).for("update");
  if (!user) throw new AppError(401, "UNAUTHENTICATED", "Please log in again.");
  requestRole({ ...principal, user }, mode);
  if (user.role !== "staff" && !user.emailVerifiedAt)
    throw new AppError(403, "EMAIL_NOT_VERIFIED", "Verify your email before continuing.");
  const [session] = await tx
    .select({ id: authSessions.id })
    .from(authSessions)
    .where(
      and(
        eq(authSessions.id, principal.sessionId),
        eq(authSessions.userId, user.id),
        eq(authSessions.passwordChangeOnly, false),
        isNull(authSessions.revokedAt),
        gt(authSessions.expiresAt, now),
      ),
    )
    .for("update");
  if (!session)
    throw new AppError(401, "UNAUTHENTICATED", "Your session expired. Please log in again.");
  const [identity] = await tx
    .select({ pending: authIdentities.mustChangePassword })
    .from(authIdentities)
    .where(and(eq(authIdentities.userId, user.id), eq(authIdentities.provider, "password")));
  if (identity?.pending)
    throw new AppError(403, "PASSWORD_CHANGE_REQUIRED", "Change your password before continuing.");
  if (mode === "technician") {
    const [profile] = await tx
      .select()
      .from(technicianProfiles)
      .where(eq(technicianProfiles.userId, user.id))
      .for("share");
    if (profile?.status !== "verified")
      throw new AppError(403, "FORBIDDEN", "Assigned services are not available for your account.");
  }
  return user;
}
