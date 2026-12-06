import { and, eq, isNull, ne } from "drizzle-orm";
import { timingSafeEqual } from "node:crypto";
import type { Database } from "../../db/index.js";
import {
  accountEmailChanges as changes,
  authIdentities,
  authSessions,
  authTokens,
  users,
} from "../../db/schema/index.js";
import { AppError, isUniqueViolation } from "../../middleware/errors.js";
import { checkWrite } from "./profile.repository.js";
import type { AccountSecurityRepository } from "./account-security.types.js";

const conflict = () =>
  new AppError(
    409,
    "EMAIL_UNAVAILABLE",
    "This email address cannot be used. Choose another address.",
  );
const sameHash = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
export function createAccountSecurityRepository(db: Database): AccountSecurityRepository {
  return {
    async passwordHash(userId) {
      const [identity] = await db
        .select({ hash: authIdentities.passwordHash })
        .from(authIdentities)
        .where(and(eq(authIdentities.userId, userId), eq(authIdentities.provider, "password")))
        .limit(1);
      return identity?.hash ?? null;
    },
    async changePassword(principal, previous, next, now) {
      return db.transaction(async (tx) => {
        const user = await checkWrite(tx, principal, now);
        const [changed] = await tx
          .update(authIdentities)
          .set({ passwordHash: next, updatedAt: now })
          .where(
            and(
              eq(authIdentities.userId, user.id),
              eq(authIdentities.provider, "password"),
              eq(authIdentities.passwordHash, previous),
            ),
          )
          .returning({ id: authIdentities.id });
        if (!changed) return false;
        await tx
          .update(authSessions)
          .set({ revokedAt: now })
          .where(
            and(
              eq(authSessions.userId, user.id),
              ne(authSessions.id, principal.sessionId),
              isNull(authSessions.revokedAt),
            ),
          );
        await tx
          .update(authTokens)
          .set({ revokedAt: now })
          .where(
            and(
              eq(authTokens.userId, user.id),
              isNull(authTokens.consumedAt),
              isNull(authTokens.revokedAt),
            ),
          );
        await tx
          .update(changes)
          .set({ expiresAt: now, attempts: 5 })
          .where(eq(changes.userId, user.id));
        return true;
      });
    },
    async issueEmailChange(principal, change) {
      await db.transaction(async (tx) => {
        const user = await checkWrite(tx, principal, change.createdAt);
        if (user.email !== change.currentEmail)
          throw new AppError(409, "ACCOUNT_CHANGED", "Refresh your account and try again.");
        const [taken] = await tx
          .select({ id: users.id })
          .from(users)
          .where(eq(users.email, change.newEmail))
          .limit(1);
        if (taken) throw conflict();
        const [previous] = await tx.select().from(changes).where(eq(changes.userId, user.id));
        if (previous && change.createdAt.getTime() - previous.createdAt.getTime() < 60000)
          throw new AppError(429, "RATE_LIMITED", "Wait one minute before requesting new codes.");
        const sameWindow =
          previous && change.createdAt.getTime() - previous.windowStart.getTime() < 3600000;
        if (sameWindow && previous.sends >= 5)
          throw new AppError(
            429,
            "RATE_LIMITED",
            "Too many email change requests. Try again later.",
          );
        const record = {
          ...change,
          sends: sameWindow ? previous.sends + 1 : 1,
          windowStart: sameWindow ? previous.windowStart : change.createdAt,
        };
        await tx
          .insert(changes)
          .values(record)
          .onConflictDoUpdate({ target: changes.userId, set: record });
      });
    },
    async confirmEmailChange(principal, email, currentHash, newHash, now) {
      try {
        return await db.transaction(async (tx) => {
          const user = await checkWrite(tx, principal, now);
          const [pending] = await tx.select().from(changes).where(eq(changes.userId, user.id));
          if (
            !pending ||
            pending.attempts >= 5 ||
            pending.expiresAt <= now ||
            pending.sessionId !== principal.sessionId ||
            pending.currentEmail !== user.email ||
            pending.newEmail !== email
          )
            return false;
          // Commit failed attempts instead of throwing inside the transaction.
          await tx
            .update(changes)
            .set({ attempts: pending.attempts + 1 })
            .where(eq(changes.userId, user.id));
          if (
            !sameHash(pending.currentCodeHash, currentHash) ||
            !sameHash(pending.newCodeHash, newHash)
          )
            return false;
          await tx
            .update(users)
            .set({ email, emailVerifiedAt: now, updatedAt: now })
            .where(eq(users.id, user.id));
          await tx
            .update(authSessions)
            .set({ revokedAt: now })
            .where(
              and(
                eq(authSessions.userId, user.id),
                ne(authSessions.id, principal.sessionId),
                isNull(authSessions.revokedAt),
              ),
            );
          await tx
            .update(authTokens)
            .set({ revokedAt: now })
            .where(
              and(
                eq(authTokens.userId, user.id),
                isNull(authTokens.consumedAt),
                isNull(authTokens.revokedAt),
              ),
            );
          // Retain issuance counters so successful changes cannot bypass the hourly limit.
          await tx
            .update(changes)
            .set({ expiresAt: now, attempts: 5 })
            .where(eq(changes.userId, user.id));
          return true;
        });
      } catch (error) {
        if (isUniqueViolation(error)) throw conflict();
        throw error;
      }
    },
  };
}
