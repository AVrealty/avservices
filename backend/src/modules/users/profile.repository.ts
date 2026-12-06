import { and, eq, gt, isNull, sql } from "drizzle-orm";
import type { Database } from "../../db/index.js";
import {
  users,
  authSessions,
  authIdentities,
  technicianProfiles,
  mediaAssets,
} from "../../db/schema/index.js";
import type { Principal } from "../auth/auth.types.js";
import type { ProfileRepository } from "./profile.types.js";
import { AppError } from "../../middleware/errors.js";

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
export async function checkWrite(tx: Transaction, principal: Principal, now: Date) {
  const [user] = await tx.select().from(users).where(eq(users.id, principal.user.id)).for("update");
  if (!user || user.accountStatus !== "active" || (!user.emailVerifiedAt && user.role !== "staff"))
    throw new AppError(403, "ACCOUNT_UNAVAILABLE", "This account cannot update its profile.");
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
    .limit(1);
  if (!session)
    throw new AppError(401, "UNAUTHENTICATED", "Your session has expired. Please log in.");
  const [identity] = await tx
    .select({ pending: authIdentities.mustChangePassword })
    .from(authIdentities)
    .where(and(eq(authIdentities.userId, user.id), eq(authIdentities.provider, "password")))
    .limit(1);
  if (identity?.pending)
    throw new AppError(
      403,
      "PASSWORD_CHANGE_REQUIRED",
      "Change your temporary password before continuing.",
    );
  return user;
}
export function createProfileRepository(db: Database): ProfileRepository {
  return {
    async get(userId) {
      const [row] = await db
        .select({ user: users, technicianStatus: technicianProfiles.status, avatar: mediaAssets })
        .from(users)
        .leftJoin(technicianProfiles, eq(technicianProfiles.userId, users.id))
        .leftJoin(
          mediaAssets,
          and(eq(mediaAssets.id, users.avatarAssetId), eq(mediaAssets.uploadedBy, users.id)),
        )
        .where(eq(users.id, userId))
        .limit(1);
      return row ?? null;
    },
    async update(principal, input, now) {
      await db.transaction(async (tx) => {
        const user = await checkWrite(tx, principal, now);
        await tx
          .update(users)
          .set({
            fullName: input.fullName,
            phone: input.phone,
            secondaryPhone: input.secondaryPhone,
            updatedAt: now,
          })
          .where(eq(users.id, user.id));
      });
    },
    async replaceAvatar(principal, image, now) {
      return db.transaction(async (tx) => {
        const user = await checkWrite(tx, principal, now);
        const [old] = user.avatarAssetId
          ? await tx
              .select()
              .from(mediaAssets)
              .where(eq(mediaAssets.id, user.avatarAssetId))
              .limit(1)
          : [];
        let avatarId: string | null = null;
        if (image) {
          const [asset] = await tx
            .insert(mediaAssets)
            .values({
              uploadedBy: user.id,
              ...image,
              resourceType: "image",
              deliveryType: "upload",
              createdAt: now,
            })
            .returning({ id: mediaAssets.id });
          avatarId = asset.id;
        }
        await tx
          .update(users)
          .set({ avatarAssetId: avatarId, updatedAt: now })
          .where(eq(users.id, user.id));
        if (
          old &&
          old.uploadedBy === user.id &&
          old.resourceType === "image" &&
          old.deliveryType === "upload" &&
          old.status === "ready"
        ) {
          const [retired] = await tx
            .update(mediaAssets)
            .set({ status: "pending_deletion" })
            .where(
              and(
                eq(mediaAssets.id, old.id),
                sql`not exists (select 1 from ${users} where ${users.avatarAssetId} = ${old.id})`,
              ),
            )
            .returning({ id: mediaAssets.id });
          return retired ? old : null;
        }
        return null;
      });
    },
    async pendingDeletion() {
      return db
        .select()
        .from(mediaAssets)
        .where(
          and(
            eq(mediaAssets.status, "pending_deletion"),
            eq(mediaAssets.resourceType, "image"),
            eq(mediaAssets.deliveryType, "upload"),
            sql`not exists (select 1 from ${users} where ${users.avatarAssetId} = ${mediaAssets.id})`,
          ),
        )
        .limit(100);
    },
    async markDeleted(id, now) {
      await db
        .update(mediaAssets)
        .set({ status: "deleted", deletedAt: now })
        .where(
          and(
            eq(mediaAssets.id, id),
            eq(mediaAssets.status, "pending_deletion"),
            sql`not exists (select 1 from ${users} where ${users.avatarAssetId} = ${mediaAssets.id})`,
          ),
        );
    },
  };
}
