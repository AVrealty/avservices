import { and, asc, eq, gt, inArray, isNull } from "drizzle-orm";
import type { Database } from "../../db/index.js";
import { users, authSessions, authIdentities } from "../../db/schema/index.js";
import type { Principal } from "../auth/auth.types.js";
import { AppError } from "../../middleware/errors.js";
import { checkAccountTarget } from "./account-mutation.policy.js";

export type AccountTransaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
export async function lockAccountMutation(
  tx: AccountTransaction,
  principal: Principal,
  id: string,
  email: string,
  now: Date,
  action: "delete" | "status",
) {
  const locked = await tx
    .select()
    .from(users)
    .where(inArray(users.id, [principal.user.id, id]))
    .orderBy(asc(users.id))
    .for("update");
  const actor = locked.find((user) => user.id === principal.user.id);
  if (
    !actor ||
    actor.role !== "admin" ||
    actor.accountStatus !== "active" ||
    !actor.emailVerifiedAt
  )
    throw new AppError(403, "FORBIDDEN", "An active admin account is required.");
  const [session] = await tx
    .select({ id: authSessions.id })
    .from(authSessions)
    .where(
      and(
        eq(authSessions.id, principal.sessionId),
        eq(authSessions.userId, actor.id),
        eq(authSessions.passwordChangeOnly, false),
        isNull(authSessions.revokedAt),
        gt(authSessions.expiresAt, now),
      ),
    )
    .for("update");
  if (!session) throw new AppError(401, "UNAUTHENTICATED", "Please log in again.");
  const [identity] = await tx
    .select({ pending: authIdentities.mustChangePassword })
    .from(authIdentities)
    .where(and(eq(authIdentities.userId, actor.id), eq(authIdentities.provider, "password")));
  if (identity?.pending)
    throw new AppError(403, "PASSWORD_CHANGE_REQUIRED", "Change your password before continuing.");
  const target = locked.find((user) => user.id === id);
  checkAccountTarget(actor.id, target, email, action);
  return target!;
}
