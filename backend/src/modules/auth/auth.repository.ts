import { and, eq, gt, gte, isNull, sql } from "drizzle-orm";
import type { Database } from "../../db/index.js";
import {
  authIdentities,
  authSessions,
  authTokens,
  technicianProfiles,
  users,
  mediaAssets,
} from "../../db/schema/index.js";
import { isUniqueViolation } from "../../middleware/errors.js";
import type { AccountVerification, AuthRepository, NewAccount } from "./auth.types.js";
import { avatarUrl } from "../../services/media/cloudinary.service.js";

export function createAuthRepository(db: Database, cloudName?: string): AuthRepository {
  return {
    async createAccount(account: NewAccount, verification: AccountVerification) {
      if (verification.method === "staff" && account.role !== "staff")
        throw new Error("Staff provisioning requires the staff role");
      if ((account.identity.provider === "google") !== (verification.method === "google"))
        throw new Error("Identity verification method does not match provider");
      try {
        return await db.transaction(async (tx) => {
          // Serialize creator/status decisions with any simultaneous account changes.
          if (account.createdBy) {
            const [creator] = await tx
              .select({ role: users.role, status: users.accountStatus })
              .from(users)
              .where(eq(users.id, account.createdBy))
              .for("update");
            if (!creator || creator.role !== "admin" || creator.status !== "active")
              throw new Error("Unauthorized account creator");
          }
          if (["admin", "staff"].includes(account.role) && !account.createdBy) {
            if (!account.bootstrap || account.role !== "admin")
              throw new Error("Admin creator is required");
            // Transaction-scoped lock prevents two simultaneous bootstrap admins.
            await tx.execute(sql`select pg_advisory_xact_lock(41680241)`);
            const [existing] = await tx
              .select({ id: users.id })
              .from(users)
              .where(eq(users.role, "admin"))
              .limit(1);
            if (existing) throw new Error("Bootstrap is unavailable after the first admin exists");
          }
          const [user] = await tx
            .insert(users)
            .values({
              fullName: account.fullName,
              email: account.email,
              phone: account.phone,
              role: account.role,
              createdBy: account.createdBy,
              emailVerifiedAt: verification.method === "google" ? verification.now : null,
            })
            .returning();
          await tx.insert(authIdentities).values(
            account.identity.provider === "password"
              ? {
                  userId: user.id,
                  provider: "password",
                  passwordHash: account.identity.passwordHash,
                  mustChangePassword: verification.method === "staff",
                  temporaryPasswordExpiresAt:
                    verification.method === "staff"
                      ? new Date(verification.now.getTime() + 24 * 3_600_000)
                      : null,
                }
              : {
                  userId: user.id,
                  provider: "google",
                  providerSubject: account.identity.subject,
                },
          );
          if (account.role === "technician")
            await tx.insert(technicianProfiles).values({ userId: user.id });
          if (verification.method === "email_code") {
            const { token } = verification;
            await tx.insert(authTokens).values({
              userId: user.id,
              purpose: "email_verification",
              tokenHash: token.hash,
              expiresAt: token.expiresAt,
              createdAt: token.now,
            });
          }
          return user;
        });
      } catch (error) {
        if (isUniqueViolation(error)) return null;
        throw error;
      }
    },
    async findPassword(email) {
      const [result] = await db
        .select({
          user: users,
          passwordHash: authIdentities.passwordHash,
          mustChangePassword: sql<boolean>`coalesce(${authIdentities.mustChangePassword}, false)`,
          temporaryPasswordExpiresAt: authIdentities.temporaryPasswordExpiresAt,
        })
        .from(users)
        .leftJoin(
          authIdentities,
          and(eq(authIdentities.userId, users.id), eq(authIdentities.provider, "password")),
        )
        .where(eq(users.email, email))
        .limit(1);
      return result ?? null;
    },
    async findGoogle(subject) {
      const [result] = await db
        .select({ user: users })
        .from(authIdentities)
        .innerJoin(users, eq(authIdentities.userId, users.id))
        .where(
          and(eq(authIdentities.provider, "google"), eq(authIdentities.providerSubject, subject)),
        )
        .limit(1);
      return result?.user ?? null;
    },
    async verifyGoogleEmail(userId, subject, email, now) {
      return db.transaction(async (tx) => {
        const [user] = await tx.select().from(users).where(eq(users.id, userId)).for("update");
        if (!user || user.accountStatus !== "active" || user.email !== email) return null;
        const [identity] = await tx
          .select({ id: authIdentities.id })
          .from(authIdentities)
          .where(
            and(
              eq(authIdentities.userId, userId),
              eq(authIdentities.provider, "google"),
              eq(authIdentities.providerSubject, subject),
            ),
          )
          .limit(1);
        if (!identity) return null;
        const [verified] = await tx
          .update(users)
          .set({ emailVerifiedAt: user.emailVerifiedAt ?? now, updatedAt: now })
          .where(eq(users.id, userId))
          .returning();
        await tx
          .update(authTokens)
          .set({ revokedAt: now })
          .where(
            and(
              eq(authTokens.userId, userId),
              eq(authTokens.purpose, "email_verification"),
              isNull(authTokens.consumedAt),
              isNull(authTokens.revokedAt),
            ),
          );
        return verified;
      });
    },
    async replacePasswordHash(userId, previous, next) {
      await db
        .update(authIdentities)
        .set({ passwordHash: next })
        .where(
          and(
            eq(authIdentities.userId, userId),
            eq(authIdentities.provider, "password"),
            eq(authIdentities.passwordHash, previous),
          ),
        );
    },
    async issueVerification(email, token) {
      return db.transaction(async (tx) => {
        const [user] = await tx.select().from(users).where(eq(users.email, email)).for("update");
        if (
          !user ||
          user.role === "staff" ||
          user.emailVerifiedAt ||
          user.accountStatus !== "active"
        )
          return null;
        // Every issuer locks this user before inspecting history or replacing tokens.
        const [history] = await tx
          .select({
            attempts: sql<number>`count(*)::int`,
            latest: sql<Date | string | null>`max(${authTokens.createdAt})`,
          })
          .from(authTokens)
          .where(
            and(
              eq(authTokens.userId, user.id),
              eq(authTokens.purpose, "email_verification"),
              gte(authTokens.createdAt, new Date(token.now.getTime() - 3_600_000)),
            ),
          );
        if (
          history.attempts >= 5 ||
          (history.latest && token.now.getTime() - new Date(history.latest).getTime() < 60_000)
        )
          return null;
        await tx
          .update(authTokens)
          .set({ revokedAt: token.now })
          .where(
            and(
              eq(authTokens.userId, user.id),
              eq(authTokens.purpose, "email_verification"),
              isNull(authTokens.consumedAt),
              isNull(authTokens.revokedAt),
            ),
          );
        await tx.insert(authTokens).values({
          userId: user.id,
          purpose: "email_verification",
          tokenHash: token.hash,
          expiresAt: token.expiresAt,
          createdAt: token.now,
        });
        return user;
      });
    },
    async consumeVerification(email, hash, now) {
      return db.transaction(async (tx) => {
        // Same lock order as replacement (user, then token), avoiding deadlocks.
        const [user] = await tx
          .select({ id: users.id, status: users.accountStatus, verified: users.emailVerifiedAt })
          .from(users)
          .where(eq(users.email, email))
          .for("update");
        if (!user || user.status !== "active" || user.verified) return false;
        const [consumed] = await tx
          .update(authTokens)
          .set({ consumedAt: now })
          .where(
            and(
              eq(authTokens.userId, user.id),
              eq(authTokens.tokenHash, hash),
              eq(authTokens.purpose, "email_verification"),
              isNull(authTokens.consumedAt),
              isNull(authTokens.revokedAt),
              gt(authTokens.expiresAt, now),
            ),
          )
          .returning({ id: authTokens.id });
        if (!consumed) return false;
        await tx
          .update(users)
          .set({ emailVerifiedAt: now, updatedAt: now })
          .where(eq(users.id, user.id));
        return true;
      });
    },
    async createSession(
      userId,
      hash,
      now,
      expiresAt,
      expectedPasswordHash,
      passwordChangeOnly = false,
    ) {
      return db.transaction(async (tx) => {
        const [user] = await tx
          .select({
            status: users.accountStatus,
            verified: users.emailVerifiedAt,
            role: users.role,
          })
          .from(users)
          .where(eq(users.id, userId))
          .for("update");
        if (!user || user.status !== "active" || (!user.verified && user.role !== "staff"))
          return false;
        if (expectedPasswordHash) {
          const [identity] = await tx
            .select({
              hash: authIdentities.passwordHash,
              mustChange: authIdentities.mustChangePassword,
              expiry: authIdentities.temporaryPasswordExpiresAt,
            })
            .from(authIdentities)
            .where(and(eq(authIdentities.userId, userId), eq(authIdentities.provider, "password")))
            .limit(1);
          if (identity?.hash !== expectedPasswordHash) return false;
          if (
            identity.mustChange !== passwordChangeOnly ||
            (identity.mustChange &&
              (!identity.expiry || identity.expiry <= now || expiresAt > identity.expiry))
          )
            return false;
        } else {
          const [identity] = await tx
            .select({ mustChange: authIdentities.mustChangePassword })
            .from(authIdentities)
            .where(and(eq(authIdentities.userId, userId), eq(authIdentities.provider, "password")))
            .limit(1);
          if (identity?.mustChange || passwordChangeOnly) return false;
        }
        await tx
          .insert(authSessions)
          .values({ userId, tokenHash: hash, expiresAt, createdAt: now, passwordChangeOnly });
        await tx
          .update(users)
          .set({ lastLoginAt: now, updatedAt: now })
          .where(eq(users.id, userId));
        return true;
      });
    },
    async issuePasswordReset(email, token) {
      return db.transaction(async (tx) => {
        const [user] = await tx.select().from(users).where(eq(users.email, email)).for("update");
        if (!user || user.accountStatus !== "active") return null;
        const [identity] = await tx
          .select({ id: authIdentities.id })
          .from(authIdentities)
          .where(and(eq(authIdentities.userId, user.id), eq(authIdentities.provider, "password")))
          .limit(1);
        if (!identity) return null;
        const [history] = await tx
          .select({
            attempts: sql<number>`count(*)::int`,
            latest: sql<Date | string | null>`max(${authTokens.createdAt})`,
          })
          .from(authTokens)
          .where(
            and(
              eq(authTokens.userId, user.id),
              eq(authTokens.purpose, "password_reset"),
              gte(authTokens.createdAt, new Date(token.now.getTime() - 3_600_000)),
            ),
          );
        if (
          history.attempts >= 5 ||
          (history.latest && token.now.getTime() - new Date(history.latest).getTime() < 60_000)
        )
          return null;
        await tx
          .update(authTokens)
          .set({ revokedAt: token.now })
          .where(
            and(
              eq(authTokens.userId, user.id),
              eq(authTokens.purpose, "password_reset"),
              isNull(authTokens.consumedAt),
              isNull(authTokens.revokedAt),
            ),
          );
        await tx.insert(authTokens).values({
          userId: user.id,
          purpose: "password_reset",
          tokenHash: token.hash,
          expiresAt: token.expiresAt,
          createdAt: token.now,
        });
        return user;
      });
    },
    async resetPassword(email, hash, passwordHash, now, expectedPasswordHash) {
      return db.transaction(async (tx) => {
        // Match token issuance/session creation lock order; consume and revoke atomically.
        const [user] = await tx.select().from(users).where(eq(users.email, email)).for("update");
        if (!user || user.accountStatus !== "active") return false;
        const [identity] = await tx
          .select({ id: authIdentities.id, hash: authIdentities.passwordHash })
          .from(authIdentities)
          .where(and(eq(authIdentities.userId, user.id), eq(authIdentities.provider, "password")))
          .limit(1);
        if (!identity || (expectedPasswordHash && identity.hash !== expectedPasswordHash))
          return false;
        const [consumed] = await tx
          .update(authTokens)
          .set({ consumedAt: now })
          .where(
            and(
              eq(authTokens.userId, user.id),
              eq(authTokens.purpose, "password_reset"),
              eq(authTokens.tokenHash, hash),
              isNull(authTokens.consumedAt),
              isNull(authTokens.revokedAt),
              gt(authTokens.expiresAt, now),
            ),
          )
          .returning({ id: authTokens.id });
        if (!consumed) return false;
        await tx
          .update(authIdentities)
          .set({
            passwordHash,
            updatedAt: now,
            mustChangePassword: false,
            temporaryPasswordExpiresAt: null,
          })
          .where(eq(authIdentities.id, identity.id));
        await tx
          .update(authSessions)
          .set({ revokedAt: now })
          .where(and(eq(authSessions.userId, user.id), isNull(authSessions.revokedAt)));
        // Do not mark an unverified email verified by resetting its password.
        await tx.update(users).set({ updatedAt: now }).where(eq(users.id, user.id));
        return true;
      });
    },
    async changeTemporaryPassword(userId, sessionId, previous, next, now) {
      return db.transaction(async (tx) => {
        const [user] = await tx.select().from(users).where(eq(users.id, userId)).for("update");
        if (!user || user.accountStatus !== "active" || user.role !== "staff") return false;
        const [session] = await tx
          .select({ id: authSessions.id })
          .from(authSessions)
          .where(
            and(
              eq(authSessions.id, sessionId),
              eq(authSessions.userId, userId),
              eq(authSessions.passwordChangeOnly, true),
              isNull(authSessions.revokedAt),
              gt(authSessions.expiresAt, now),
            ),
          )
          .limit(1);
        if (!session) return false;
        const [changed] = await tx
          .update(authIdentities)
          .set({
            passwordHash: next,
            mustChangePassword: false,
            temporaryPasswordExpiresAt: null,
            updatedAt: now,
          })
          .where(
            and(
              eq(authIdentities.userId, userId),
              eq(authIdentities.provider, "password"),
              eq(authIdentities.passwordHash, previous),
              eq(authIdentities.mustChangePassword, true),
              gt(authIdentities.temporaryPasswordExpiresAt, now),
            ),
          )
          .returning({ id: authIdentities.id });
        if (!changed) return false;
        await tx
          .update(authSessions)
          .set({ revokedAt: now })
          .where(and(eq(authSessions.userId, userId), isNull(authSessions.revokedAt)));
        await tx
          .update(authTokens)
          .set({ revokedAt: now })
          .where(
            and(
              eq(authTokens.userId, userId),
              isNull(authTokens.consumedAt),
              isNull(authTokens.revokedAt),
            ),
          );
        return true;
      });
    },
    async findSession(hash, now) {
      const [result] = await db
        .select({
          user: users,
          technicianStatus: technicianProfiles.status,
          sessionId: authSessions.id,
          avatarPublicId: mediaAssets.publicId,
          avatarStatus: mediaAssets.status,
          avatarResourceType: mediaAssets.resourceType,
          avatarDeliveryType: mediaAssets.deliveryType,
          passwordChangeOnly: authSessions.passwordChangeOnly,
          mustChangePassword: sql<boolean>`coalesce(${authIdentities.mustChangePassword}, false)`,
          temporaryPasswordExpiresAt: authIdentities.temporaryPasswordExpiresAt,
        })
        .from(authSessions)
        .innerJoin(users, eq(authSessions.userId, users.id))
        .leftJoin(
          authIdentities,
          and(eq(authIdentities.userId, users.id), eq(authIdentities.provider, "password")),
        )
        .leftJoin(technicianProfiles, eq(technicianProfiles.userId, users.id))
        .leftJoin(
          mediaAssets,
          and(eq(mediaAssets.id, users.avatarAssetId), eq(mediaAssets.uploadedBy, users.id)),
        )
        .where(
          and(
            eq(authSessions.tokenHash, hash),
            isNull(authSessions.revokedAt),
            gt(authSessions.expiresAt, now),
          ),
        )
        .limit(1);
      if (!result) return null;
      const { avatarPublicId, avatarStatus, avatarResourceType, avatarDeliveryType, ...principal } =
        result;
      return {
        ...principal,
        avatarUrl:
          avatarStatus === "ready" &&
          avatarResourceType === "image" &&
          avatarDeliveryType === "upload"
            ? avatarUrl(cloudName, avatarPublicId)
            : null,
      };
    },
    async revokeSession(hash, now) {
      await db
        .update(authSessions)
        .set({ revokedAt: now })
        .where(and(eq(authSessions.tokenHash, hash), isNull(authSessions.revokedAt)));
    },
  };
}
