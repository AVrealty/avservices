import { randomUUID } from "node:crypto";
import { and, asc, eq, gt, inArray, lt, lte, ne, or, sql } from "drizzle-orm";
import type { Database } from "../../db/index.js";
import {
  mediaUploadIntents as uploads,
  mediaAssets,
  serviceRequestAttachments,
  serviceReportAttachments,
} from "../../db/schema/index.js";
import { AppError } from "../../middleware/errors.js";
import { lockRequestActor, requestRole } from "./requests.policy.js";
import { requestLimits, safeFilename, uploadFormats } from "./requests.validation.js";
import type { RequestsRepository } from "./requests.types.js";
import { lockReportUpload, reportUploadScope } from "../work/report-upload.policy.js";

export function createRequestUploadsRepository(
  db: Database,
  purpose: "intake" | "report" = "intake",
): Pick<
  RequestsRepository,
  | "issueUpload"
  | "getUpload"
  | "completeUpload"
  | "discardUpload"
  | "cleanupCandidates"
  | "finishCleanup"
> {
  return {
    async issueUpload(principal, input, now) {
      return db.transaction(async (tx) => {
        const assignmentId =
          purpose === "report"
            ? await lockReportUpload(tx, principal, input.draftKey, now)
            : (await lockRequestActor(tx, principal, "customer", now), null);
        const [existing] = await tx
          .select()
          .from(uploads)
          .where(
            and(
              eq(uploads.uploadedBy, principal.user.id),
              eq(uploads.draftKey, input.draftKey),
              eq(uploads.clientFileKey, input.clientFileKey),
            ),
          );
        if (existing) {
          if ((existing.purpose ?? "intake") !== purpose || existing.assignmentId !== assignmentId)
            throw new AppError(
              409,
              "UPLOAD_CONFLICT",
              "This file belongs to another upload context.",
            );
          if (
            existing.declaredMimeType !== input.mimeType ||
            existing.declaredSizeBytes !== input.sizeBytes ||
            existing.originalFilename !== safeFilename(input.filename)
          )
            throw new AppError(
              409,
              "UPLOAD_CONFLICT",
              "This file changed. Remove it and select it again.",
            );
          if (existing.expiresAt <= now || ["cleaned", "pending_cleanup"].includes(existing.state))
            throw new AppError(
              410,
              "UPLOAD_EXPIRED",
              "This upload expired. Remove the file and select it again.",
            );
          if (existing.state === "attached")
            throw new AppError(
              409,
              "UPLOAD_USED",
              "This file already belongs to a submitted request.",
            );
          return existing;
        }
        const active = await tx
          .select({ draftKey: uploads.draftKey, size: uploads.declaredSizeBytes })
          .from(uploads)
          .where(
            and(
              eq(uploads.uploadedBy, principal.user.id),
              inArray(uploads.state, ["issued", "ready"]),
              gt(uploads.expiresAt, now),
            ),
          );
        const batch = active.filter((upload) => upload.draftKey === input.draftKey);
        if (
          active.length >= 12 ||
          batch.length >= requestLimits.maxAttachments ||
          batch.reduce((sum, file) => sum + file.size, 0) + input.sizeBytes >
            requestLimits.totalBytes
        )
          throw new AppError(
            409,
            "UPLOAD_LIMIT",
            "Remove an unused upload before adding another file.",
          );
        const id = randomUUID(),
          expiresAt = new Date(now.getTime() + 3_600_000);
        const [intent] = await tx
          .insert(uploads)
          .values({
            id,
            uploadedBy: principal.user.id,
            draftKey: input.draftKey,
            purpose,
            assignmentId,
            clientFileKey: input.clientFileKey,
            publicId: `av-services/requests/${principal.user.id}/${id}`,
            resourceType: uploadFormats[input.mimeType].resourceType,
            originalFilename: safeFilename(input.filename),
            declaredMimeType: input.mimeType,
            declaredSizeBytes: input.sizeBytes,
            expiresAt,
            nextCleanupAt: new Date(expiresAt.getTime() + 10 * 60_000),
            createdAt: now,
            updatedAt: now,
          })
          .returning();
        return intent;
      });
    },
    async getUpload(principal, id, now) {
      if (purpose === "intake") requestRole(principal, "customer");
      const [intent] = await db
        .select()
        .from(uploads)
        .where(and(eq(uploads.id, id), eq(uploads.uploadedBy, principal.user.id)));
      if (!intent) throw new AppError(404, "UPLOAD_NOT_FOUND", "This upload is not available.");
      if ((intent.purpose ?? "intake") !== purpose)
        throw new AppError(404, "UPLOAD_NOT_FOUND", "This upload is not available.");
      if (purpose === "report") await reportUploadScope(db, principal, intent.draftKey);
      if (intent.expiresAt <= now || !["issued", "ready"].includes(intent.state))
        throw new AppError(
          410,
          "UPLOAD_EXPIRED",
          "This upload is no longer available. Remove the file and select it again.",
        );
      return intent;
    },
    async completeUpload(principal, id, asset, now) {
      return db.transaction(async (tx) => {
        if (purpose === "report") {
          const [upload] = await tx
            .select()
            .from(uploads)
            .where(
              and(
                eq(uploads.id, id),
                eq(uploads.uploadedBy, principal.user.id),
                eq(uploads.purpose, "report"),
              ),
            );
          if (!upload) throw new AppError(404, "UPLOAD_NOT_FOUND", "This upload is not available.");
          await lockReportUpload(tx, principal, upload.draftKey, now);
        } else await lockRequestActor(tx, principal, "customer", now);
        const [intent] = await tx
          .select()
          .from(uploads)
          .where(and(eq(uploads.id, id), eq(uploads.uploadedBy, principal.user.id)))
          .for("update");
        if (!intent) throw new AppError(404, "UPLOAD_NOT_FOUND", "This upload is not available.");
        if ((intent.purpose ?? "intake") !== purpose)
          throw new AppError(404, "UPLOAD_NOT_FOUND", "This upload is not available.");
        if (intent.expiresAt <= now || !["issued", "ready"].includes(intent.state))
          throw new AppError(410, "UPLOAD_EXPIRED", "This upload is no longer available.");
        if (intent.state === "ready") return intent;
        if (
          asset.publicId !== intent.publicId ||
          asset.resourceType !== intent.resourceType ||
          Number(asset.sizeBytes) !== intent.declaredSizeBytes
        )
          throw new AppError(
            400,
            "INVALID_UPLOAD",
            "The uploaded file does not match the selected file.",
          );
        const [stored] = await tx
          .insert(mediaAssets)
          .values({
            ...asset,
            uploadedBy: principal.user.id,
            deliveryType: "authenticated",
            createdAt: now,
          })
          .returning({ id: mediaAssets.id });
        const [ready] = await tx
          .update(uploads)
          .set({ state: "ready", mediaAssetId: stored.id, updatedAt: now })
          .where(eq(uploads.id, id))
          .returning();
        return ready;
      });
    },
    async discardUpload(principal, id, now) {
      await db.transaction(async (tx) => {
        if (purpose === "report") {
          const [upload] = await tx
            .select()
            .from(uploads)
            .where(
              and(
                eq(uploads.id, id),
                eq(uploads.uploadedBy, principal.user.id),
                eq(uploads.purpose, "report"),
              ),
            );
          if (!upload) throw new AppError(404, "UPLOAD_NOT_FOUND", "This upload is not available.");
          await lockReportUpload(tx, principal, upload.draftKey, now);
        } else await lockRequestActor(tx, principal, "customer", now);
        const [intent] = await tx
          .select()
          .from(uploads)
          .where(and(eq(uploads.id, id), eq(uploads.uploadedBy, principal.user.id)))
          .for("update");
        if (!intent) throw new AppError(404, "UPLOAD_NOT_FOUND", "This upload is not available.");
        if ((intent.purpose ?? "intake") !== purpose)
          throw new AppError(404, "UPLOAD_NOT_FOUND", "This upload is not available.");
        if (intent.state === "attached")
          throw new AppError(409, "UPLOAD_USED", "Submitted attachments cannot be removed here.");
        if (intent.state === "cleaned") return;
        await tx
          .update(uploads)
          .set({ state: "pending_cleanup", updatedAt: now })
          .where(eq(uploads.id, id));
        if (intent.mediaAssetId)
          await tx
            .update(mediaAssets)
            .set({ status: "pending_deletion" })
            .where(eq(mediaAssets.id, intent.mediaAssetId));
      });
    },
    async cleanupCandidates(now) {
      return db
        .select()
        .from(uploads)
        .where(
          and(
            ne(uploads.state, "attached"),
            lte(uploads.nextCleanupAt, now),
            or(
              ne(uploads.state, "cleaned"),
              gt(uploads.createdAt, new Date(now.getTime() - 24 * 3_600_000)),
            ),
            lt(uploads.expiresAt, new Date(now.getTime() - 10 * 60_000)),
            sql`not exists (select 1 from ${serviceRequestAttachments} where ${serviceRequestAttachments.mediaAssetId} = ${uploads.mediaAssetId})`,
            sql`not exists (select 1 from ${serviceReportAttachments} where ${serviceReportAttachments.mediaAssetId} = ${uploads.mediaAssetId})`,
          ),
        )
        .orderBy(asc(uploads.nextCleanupAt), asc(uploads.id))
        .limit(50);
    },
    async finishCleanup(id, now, confirmed) {
      await db.transaction(async (tx) => {
        const [intent] = await tx
          .select()
          .from(uploads)
          .where(and(eq(uploads.id, id), ne(uploads.state, "attached")))
          .for("update");
        if (!intent) return;
        const [linked] = intent.mediaAssetId
          ? await tx
              .select({ id: serviceRequestAttachments.id })
              .from(serviceRequestAttachments)
              .where(eq(serviceRequestAttachments.mediaAssetId, intent.mediaAssetId))
              .limit(1)
          : [];
        if (linked) return;
        const [reportLinked] = intent.mediaAssetId
          ? await tx
              .select({ id: serviceReportAttachments.id })
              .from(serviceReportAttachments)
              .where(eq(serviceReportAttachments.mediaAssetId, intent.mediaAssetId))
              .limit(1)
          : [];
        if (reportLinked) return;
        await tx
          .update(uploads)
          .set({
            state: confirmed ? "cleaned" : "pending_cleanup",
            nextCleanupAt: new Date(now.getTime() + (confirmed ? 3_600_000 : 10 * 60_000)),
            updatedAt: now,
          })
          .where(eq(uploads.id, id));
        if (confirmed && intent.mediaAssetId)
          await tx
            .update(mediaAssets)
            .set({ status: "deleted", deletedAt: now })
            .where(eq(mediaAssets.id, intent.mediaAssetId));
      });
    },
  };
}
