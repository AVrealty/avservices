import { and, desc, eq, isNull } from "drizzle-orm";
import type { Database } from "../../db/index.js";
import { users, authIdentities, authSessions, authTokens } from "../../db/schema/index.js";
import { AppError, isUniqueViolation } from "../../middleware/errors.js";
import type { StaffRepository, StaffAccount } from "./staff.types.js";

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
async function checkCreator(tx: Transaction, id: string) {
  const [creator] = await tx.select().from(users).where(eq(users.id, id)).for("update");
  if (
    !creator ||
    creator.role !== "admin" ||
    creator.accountStatus !== "active" ||
    !creator.emailVerifiedAt
  )
    throw new AppError(403, "FORBIDDEN", "An active admin account is required.");
  const [identity] = await tx
    .select({ mustChange: authIdentities.mustChangePassword })
    .from(authIdentities)
    .where(and(eq(authIdentities.userId, id), eq(authIdentities.provider, "password")))
    .limit(1);
  if (identity?.mustChange)
    throw new AppError(403, "PASSWORD_CHANGE_REQUIRED", "Change your password before continuing.");
}
const projection = {
  id: users.id,
  fullName: users.fullName,
  email: users.email,
  phone: users.phone,
  accountStatus: users.accountStatus,
  createdAt: users.createdAt,
  mustChangePassword: authIdentities.mustChangePassword,
  temporaryPasswordExpiresAt: authIdentities.temporaryPasswordExpiresAt,
};
export function createStaffRepository(db: Database): StaffRepository {
  return {
    async create(creatorId, input, credential) {
      try {
        return await db.transaction(async (tx) => {
          await checkCreator(tx, creatorId);
          const [user] = await tx
            .insert(users)
            .values({
              ...input,
              role: "staff",
              createdBy: creatorId,
              emailVerifiedAt: null,
              createdAt: credential.now,
            })
            .returning();
          await tx.insert(authIdentities).values({
            userId: user.id,
            provider: "password",
            passwordHash: credential.passwordHash,
            mustChangePassword: true,
            temporaryPasswordExpiresAt: credential.expiresAt,
            createdAt: credential.now,
            updatedAt: credential.now,
          });
          return {
            id: user.id,
            fullName: user.fullName,
            email: user.email,
            phone: user.phone,
            accountStatus: user.accountStatus,
            createdAt: user.createdAt,
            mustChangePassword: true,
            temporaryPasswordExpiresAt: credential.expiresAt,
          };
        });
      } catch (error) {
        if (isUniqueViolation(error)) return null;
        throw error;
      }
    },
    async resend(creatorId, staffId, credential) {
      return db.transaction(async (tx) => {
        await checkCreator(tx, creatorId);
        const [user] = await tx.select().from(users).where(eq(users.id, staffId)).for("update");
        if (!user || user.role !== "staff" || user.accountStatus !== "active")
          throw new AppError(409, "STAFF_UNAVAILABLE", "An active staff account is required.");
        const [identity] = await tx
          .select()
          .from(authIdentities)
          .where(and(eq(authIdentities.userId, staffId), eq(authIdentities.provider, "password")))
          .limit(1);
        if (!identity?.mustChangePassword)
          throw new AppError(
            409,
            "ONBOARDING_COMPLETE",
            "This staff member has already set their password. Use password recovery instead.",
          );
        if (credential.now.getTime() - identity.updatedAt.getTime() < 60_000)
          throw new AppError(
            429,
            "RATE_LIMITED",
            "Wait at least 60 seconds before resending staff credentials.",
            60,
          );
        await tx
          .update(authIdentities)
          .set({
            passwordHash: credential.passwordHash,
            temporaryPasswordExpiresAt: credential.expiresAt,
            updatedAt: credential.now,
          })
          .where(eq(authIdentities.id, identity.id));
        await tx
          .update(authSessions)
          .set({ revokedAt: credential.now })
          .where(and(eq(authSessions.userId, staffId), isNull(authSessions.revokedAt)));
        await tx
          .update(authTokens)
          .set({ revokedAt: credential.now })
          .where(
            and(
              eq(authTokens.userId, staffId),
              isNull(authTokens.consumedAt),
              isNull(authTokens.revokedAt),
            ),
          );
        return {
          id: user.id,
          fullName: user.fullName,
          email: user.email,
          phone: user.phone,
          accountStatus: user.accountStatus,
          createdAt: user.createdAt,
          mustChangePassword: true,
          temporaryPasswordExpiresAt: credential.expiresAt,
        } satisfies StaffAccount;
      });
    },
    async list(page) {
      return db
        .select(projection)
        .from(users)
        .innerJoin(
          authIdentities,
          and(eq(authIdentities.userId, users.id), eq(authIdentities.provider, "password")),
        )
        .where(eq(users.role, "staff"))
        .orderBy(desc(users.createdAt), desc(users.id))
        .limit(21)
        .offset((page - 1) * 20);
    },
  };
}
