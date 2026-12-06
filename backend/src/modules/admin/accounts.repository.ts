import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import type { Database } from "../../db/index.js";
import {
  users,
  authIdentities,
  authSessions,
  authTokens,
  technicianProfiles,
  mediaAssets,
} from "../../db/schema/index.js";
import type { AccountsRepository } from "./accounts.types.js";
import { deleteAccount } from "./account-deletion.repository.js";
import { lockAccountMutation } from "./account-mutation.repository.js";

const projection = {
  id: users.id,
  fullName: users.fullName,
  email: users.email,
  phone: users.phone,
  role: users.role,
  accountStatus: users.accountStatus,
  createdAt: users.createdAt,
  lastLoginAt: users.lastLoginAt,
  emailVerifiedAt: users.emailVerifiedAt,
  createdBy: users.createdBy,
  technicianStatus: technicianProfiles.status,
  mustChangePassword: sql<boolean>`coalesce(${authIdentities.mustChangePassword}, false)`,
  avatarPublicId: mediaAssets.publicId,
  avatarStatus: mediaAssets.status,
  avatarResourceType: mediaAssets.resourceType,
  avatarDeliveryType: mediaAssets.deliveryType,
};
export function createAccountsRepository(db: Database): AccountsRepository {
  const base = () =>
    db
      .select(projection)
      .from(users)
      .leftJoin(
        authIdentities,
        and(eq(authIdentities.userId, users.id), eq(authIdentities.provider, "password")),
      )
      .leftJoin(technicianProfiles, eq(technicianProfiles.userId, users.id))
      .leftJoin(
        mediaAssets,
        and(eq(mediaAssets.id, users.avatarAssetId), eq(mediaAssets.uploadedBy, users.id)),
      );
  return {
    remove: (principal, id, email, now) => deleteAccount(db, principal, id, email, now),
    async setStatus(principal, id, status, email, now) {
      await db.transaction(async (tx) => {
        const target = await lockAccountMutation(tx, principal, id, email, now, "status");
        if (target.accountStatus === status) return;
        await tx
          .update(users)
          .set({ accountStatus: status, updatedAt: now })
          .where(eq(users.id, id));
        // Restoring access must never revive a cookie or recovery code issued before suspension.
        await tx.update(authSessions).set({ revokedAt: now }).where(eq(authSessions.userId, id));
        await tx.update(authTokens).set({ revokedAt: now }).where(eq(authTokens.userId, id));
      });
    },
    async summary() {
      const [summary] = await db
        .select({
          staff: sql<number>`count(*) filter (where ${users.role} = 'staff')`.mapWith(Number),
          total: sql<number>`count(*)`.mapWith(Number),
          active: sql<number>`count(*) filter (where ${users.accountStatus} = 'active')`.mapWith(
            Number,
          ),
          suspended:
            sql<number>`count(*) filter (where ${users.accountStatus} = 'suspended')`.mapWith(
              Number,
            ),
        })
        .from(users);
      return summary;
    },
    async list(filters) {
      const escaped = filters.search?.replace(/[\\%_]/g, "\\$&");
      return base()
        .where(
          and(
            filters.role ? eq(users.role, filters.role) : undefined,
            filters.status ? eq(users.accountStatus, filters.status) : undefined,
            escaped
              ? or(ilike(users.fullName, `%${escaped}%`), ilike(users.email, `%${escaped}%`))
              : undefined,
          ),
        )
        .orderBy(desc(users.createdAt), desc(users.id))
        .limit(21)
        .offset((filters.page - 1) * 20);
    },
    async get(id) {
      const [account] = await base().where(eq(users.id, id)).limit(1);
      return account ?? null;
    },
  };
}
