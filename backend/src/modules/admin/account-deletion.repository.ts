import { and, eq, inArray, ne } from "drizzle-orm";
import type { Database } from "../../db/index.js";
import {
  users,
  authSessions,
  authIdentities,
  authTokens,
  mediaAssets,
  technicianProfiles,
  serviceRequests,
  serviceAssignments,
  mediaUploadIntents,
} from "../../db/schema/index.js";
import type { Principal } from "../auth/auth.types.js";
import { AppError } from "../../middleware/errors.js";
import { lockAccountMutation } from "./account-mutation.repository.js";

function foreignKeyViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const detail = error as { code?: string; cause?: unknown };
  return detail.code === "23503" || foreignKeyViolation(detail.cause);
}

export async function deleteAccount(
  db: Database,
  principal: Principal,
  id: string,
  confirmationEmail: string,
  now: Date,
) {
  try {
    return await db.transaction(async (tx) => {
      const target = await lockAccountMutation(tx, principal, id, confirmationEmail, now, "delete");
      if (target.role === "technician") {
        const [assignment] = await tx
          .select({ id: serviceAssignments.id })
          .from(serviceAssignments)
          .where(eq(serviceAssignments.technicianId, id))
          .limit(1);
        if (assignment)
          throw new AppError(
            409,
            "ACCOUNT_HAS_DEPENDENCIES",
            "This technician has assignment history. Suspend or deactivate the account to preserve it.",
          );
      }
      const [history] = await tx
        .select({ id: serviceRequests.id })
        .from(serviceRequests)
        .where(eq(serviceRequests.customerId, id))
        .limit(1);
      if (history)
        throw new AppError(
          409,
          "ACCOUNT_HAS_DEPENDENCIES",
          "This customer has service requests. Suspend or deactivate the account to preserve its history.",
        );
      const staged = await tx
        .select()
        .from(mediaUploadIntents)
        .where(eq(mediaUploadIntents.uploadedBy, id))
        .for("update");
      if (staged.some((intent) => intent.state === "attached"))
        throw new AppError(
          409,
          "ACCOUNT_HAS_DEPENDENCIES",
          "This account has submitted request attachments.",
        );

      const assets = await tx
        .select()
        .from(mediaAssets)
        .where(eq(mediaAssets.uploadedBy, id))
        .for("update");
      // Future document/service dependencies must be handled explicitly, never cascade-purged.
      if (
        assets.some(
          (asset) =>
            !(asset.resourceType === "image" && asset.deliveryType === "upload") &&
            !staged.some(
              (intent) => intent.mediaAssetId === asset.id && intent.publicId === asset.publicId,
            ),
        )
      )
        throw new AppError(
          409,
          "ACCOUNT_HAS_DEPENDENCIES",
          "This account has stored documents that must be reviewed before deletion.",
        );
      const assetIds = assets.map((asset) => asset.id);
      if (assetIds.length) {
        const [shared] = await tx
          .select({ id: users.id })
          .from(users)
          .where(and(ne(users.id, id), inArray(users.avatarAssetId, assetIds)))
          .limit(1);
        if (shared)
          throw new AppError(
            409,
            "ACCOUNT_HAS_DEPENDENCIES",
            "This account has media referenced by another account. Review it before deletion.",
          );
      }
      await tx.update(users).set({ avatarAssetId: null, updatedAt: now }).where(eq(users.id, id));
      // Keep unowned metadata as a durable Cloudinary cleanup queue after the user is gone.
      await tx
        .update(mediaAssets)
        .set({ uploadedBy: null, status: "pending_deletion" })
        .where(and(eq(mediaAssets.uploadedBy, id), ne(mediaAssets.status, "deleted")));
      await tx.update(mediaAssets).set({ uploadedBy: null }).where(eq(mediaAssets.uploadedBy, id));
      await tx
        .update(mediaUploadIntents)
        .set({ state: "pending_cleanup", updatedAt: now })
        .where(and(eq(mediaUploadIntents.uploadedBy, id), ne(mediaUploadIntents.state, "cleaned")));
      await tx
        .update(users)
        .set({ createdBy: null, updatedAt: now })
        .where(eq(users.createdBy, id));
      await tx.delete(authSessions).where(eq(authSessions.userId, id));
      await tx.delete(authTokens).where(eq(authTokens.userId, id));
      await tx.delete(authIdentities).where(eq(authIdentities.userId, id));
      await tx.delete(technicianProfiles).where(eq(technicianProfiles.userId, id));
      await tx.delete(users).where(eq(users.id, id));
      return assets.filter(
        (asset) =>
          asset.status !== "deleted" &&
          asset.resourceType === "image" &&
          asset.deliveryType === "upload",
      );
    });
  } catch (error) {
    if (foreignKeyViolation(error))
      throw new AppError(
        409,
        "ACCOUNT_HAS_DEPENDENCIES",
        "This account has related records that must be reviewed before deletion.",
      );
    throw error;
  }
}
