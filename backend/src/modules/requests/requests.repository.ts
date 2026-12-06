import { and, asc, desc, eq, gt, gte, inArray, lt, ne, or, sql } from "drizzle-orm";
import type { Database } from "../../db/index.js";
import {
  users,
  serviceCategories as categories,
  serviceRequests as requests,
  serviceRequestItems as items,
  serviceRequestAttachments as attachments,
  serviceRequestEvents as events,
  mediaAssets,
  mediaUploadIntents as uploads,
  notificationOutbox,
} from "../../db/schema/index.js";
import type { RequestsRepository } from "./requests.types.js";
import type { Principal } from "../auth/auth.types.js";
import { AppError } from "../../middleware/errors.js";
import { lockRequestActor, requestRole } from "./requests.policy.js";
import { requestLimits, encodeRequestCursor } from "./requests.validation.js";
import { createRequestUploadsRepository } from "./request-uploads.repository.js";
import {
  requestReadRole,
  requestScope,
  technicianItemScope,
} from "../assignments/assignments.scope.js";
import { readAssignmentViews } from "../assignments/assignments.read.repository.js";
import {
  serviceAssignments,
  serviceAppointments,
  serviceAssignmentItems,
} from "../../db/schema/index.js";
import { inspectionDateSql, serviceDate } from "../assignments/inspection-date.js";
import { createNotices } from "../notifications/notifications.repository.js";
import { notificationJobs } from "../../services/notifications/notification-jobs.js";
import { retryTransaction } from "../work/work.policy.js";
import { readAdminRequestAnalytics } from "../admin/request-analytics.repository.js";
import { readStaffOverview } from "./staff-overview.repository.js";
import { avatarUrl } from "../../services/media/cloudinary.service.js";

const scope = (principal: Principal) => requestScope(principal);
const summaryProjection = {
  id: requests.id,
  requestNumber: requests.requestNumber,
  status: requests.status,
  priority: requests.priority,
  version: requests.version,
  createdAt: requests.createdAt,
  city: requests.city,
};
export function createRequestsRepository(db: Database, cloudName?: string): RequestsRepository {
  return {
    ...createRequestUploadsRepository(db),
    async categories() {
      return db
        .select({ id: categories.id, name: categories.name })
        .from(categories)
        .where(eq(categories.isActive, true))
        .orderBy(asc(categories.displayOrder), asc(categories.id));
    },
    async create(principal, input, hash, staffEmails, now) {
      return retryTransaction(() =>
        db.transaction(async (tx) => {
          const actor = await lockRequestActor(tx, principal, "customer", now);
          const [existing] = await tx
            .select()
            .from(requests)
            .where(
              and(
                eq(requests.customerId, actor.id),
                eq(requests.submissionKey, input.submissionKey),
              ),
            );
          if (existing) {
            if (existing.payloadHash !== hash)
              throw new AppError(
                409,
                "SUBMISSION_CONFLICT",
                "This submission was already saved with different details. Check your requests before continuing.",
              );
            return { request: existing, replayed: true };
          }
          const categoryIds = [...input.categoryIds].sort();
          const selectedCategories = await tx
            .select()
            .from(categories)
            .where(inArray(categories.id, categoryIds))
            .orderBy(asc(categories.id))
            .for("share");
          if (
            selectedCategories.length !== categoryIds.length ||
            selectedCategories.some((category) => !category.isActive)
          )
            throw new AppError(
              409,
              "SERVICE_UNAVAILABLE",
              "One of the selected services is no longer available. Review your selected services.",
            );
          const selectedUploads = input.attachments.length
            ? await tx
                .select()
                .from(uploads)
                .where(
                  inArray(
                    uploads.id,
                    input.attachments.map((file) => file.uploadIntentId),
                  ),
                )
                .orderBy(asc(uploads.id))
                .for("update")
            : [];
          if (
            selectedUploads.length !== input.attachments.length ||
            selectedUploads.some(
              (file) =>
                file.uploadedBy !== actor.id ||
                file.purpose !== "intake" ||
                file.assignmentId !== null ||
                file.draftKey !== input.submissionKey ||
                file.state !== "ready" ||
                !file.mediaAssetId ||
                file.expiresAt <= now,
            )
          )
            throw new AppError(
              409,
              "UPLOAD_UNAVAILABLE",
              "One or more attachments are unavailable. Review the files and try again.",
            );
          const assetIds = selectedUploads.map((file) => file.mediaAssetId!);
          const assets = assetIds.length
            ? await tx
                .select()
                .from(mediaAssets)
                .where(inArray(mediaAssets.id, assetIds))
                .orderBy(asc(mediaAssets.id))
                .for("update")
            : [];
          if (
            assets.length !== selectedUploads.length ||
            assets.some(
              (asset) =>
                asset.uploadedBy !== actor.id ||
                asset.status !== "ready" ||
                asset.deliveryType !== "authenticated" ||
                !["image", "video"].includes(asset.resourceType),
            ) ||
            assets.reduce((sum, asset) => sum + Number(asset.sizeBytes), 0) >
              requestLimits.totalBytes
          )
            throw new AppError(
              409,
              "INVALID_ATTACHMENTS",
              "Check the attachments before submitting again.",
            );
          for (const intent of selectedUploads) {
            const asset = assets.find((asset) => asset.id === intent.mediaAssetId)!;
            if (
              asset.publicId !== intent.publicId ||
              asset.resourceType !== intent.resourceType ||
              asset.mimeType !== intent.declaredMimeType ||
              Number(asset.sizeBytes) !== intent.declaredSizeBytes ||
              asset.sizeBytes <= 0n ||
              Number(asset.sizeBytes) >
                (asset.resourceType === "image"
                  ? requestLimits.imageBytes
                  : requestLimits.videoBytes)
            )
              throw new AppError(
                409,
                "INVALID_ATTACHMENTS",
                "Check the attachments before submitting again.",
              );
          }
          const [saved] = await tx
            .insert(requests)
            .values({
              customerId: actor.id,
              submissionKey: input.submissionKey,
              payloadHash: hash,
              description: input.description,
              streetAddress: input.streetAddress,
              city: input.city,
              postalCode: input.postalCode,
              latitude: input.location.latitude,
              longitude: input.location.longitude,
              locationAccuracyMeters: input.location.accuracyMeters ?? null,
              preferredTiming: input.preferredTiming,
              priority: input.priority,
              createdAt: now,
              updatedAt: now,
            })
            .returning();
          await tx.insert(items).values(
            input.categoryIds.map((categoryId, position) => ({
              categoryId,
              requestId: saved.id,
              position,
              createdAt: now,
              updatedAt: now,
            })),
          );
          if (input.attachments.length) {
            await tx.insert(attachments).values(
              input.attachments.map((file, position) => {
                const intent = selectedUploads.find((intent) => intent.id === file.uploadIntentId)!;
                return {
                  requestId: saved.id,
                  requestItemId: null,
                  mediaAssetId: intent.mediaAssetId!,
                  originalFilename: intent.originalFilename,
                  position,
                  createdAt: now,
                };
              }),
            );
            await tx
              .update(uploads)
              .set({ state: "attached", updatedAt: now })
              .where(
                inArray(
                  uploads.id,
                  selectedUploads.map((file) => file.id),
                ),
              );
          }
          await tx.insert(events).values({
            requestId: saved.id,
            requestVersion: 1,
            eventType: "submitted",
            toStatus: "submitted",
            toPriority: input.priority,
            actorUserId: actor.id,
            actorRole: "customer",
            details: { actorName: actor.fullName },
            createdAt: now,
          });
          const staffRecipients = await tx
            .select({ email: users.email })
            .from(users)
            .where(and(eq(users.role, "staff"), eq(users.accountStatus, "active")));
          const recipientEmails = [
            ...new Set([...staffRecipients.map((staff) => staff.email), ...staffEmails]),
          ];
          await tx.insert(notificationOutbox).values(
            notificationJobs([
              {
                requestId: saved.id,
                kind: "customer_receipt" as const,
                recipientEmail: actor.email,
                createdAt: now,
                updatedAt: now,
              },
              ...recipientEmails.map((recipientEmail) => ({
                requestId: saved.id,
                kind: "staff_new_request" as const,
                recipientEmail,
                createdAt: now,
                updatedAt: now,
              })),
            ]),
          );
          await createNotices(
            tx,
            {
              requestId: saved.id,
              sourceKey: `submission:${saved.id}`,
              title: "New service request",
              body: `Request AV-${saved.requestNumber.toString().padStart(6, "0")} is ready for review.`,
              staff: true,
            },
            now,
            actor.id,
          );
          return { request: saved, replayed: false };
        }),
      );
    },
    async list(principal, filters) {
      requestReadRole(principal);
      const compare = filters.sort === "oldest" ? gt : lt;
      const order = filters.sort === "oldest" ? asc : desc;
      const rows = await db
        .select(summaryProjection)
        .from(requests)
        .where(
          and(
            scope(principal),
            filters.group === "active"
              ? ne(requests.status, "closed")
              : filters.group === "completed"
                ? eq(requests.status, "closed")
                : undefined,
            filters.q
              ? or(
                  sql`strpos(lower('AV-' || lpad(${requests.requestNumber}::text, greatest(6, length(${requests.requestNumber}::text)), '0')), lower(${filters.q})) > 0`,
                  sql`exists (select 1 from ${items} inner join ${categories} on ${categories.id} = ${items.categoryId} where ${items.requestId} = ${requests.id} and strpos(lower(${categories.name}), lower(${filters.q})) > 0)`,
                )
              : undefined,
            filters.status ? eq(requests.status, filters.status) : undefined,
            filters.priority ? eq(requests.priority, filters.priority) : undefined,
            filters.from
              ? principal.user.role === "customer"
                ? sql`${requests.createdAt} >= (${filters.from}::date::timestamp at time zone 'America/Chicago')`
                : gte(requests.createdAt, new Date(`${filters.from}T00:00:00Z`))
              : undefined,
            filters.to
              ? principal.user.role === "customer"
                ? sql`${requests.createdAt} < ((${filters.to}::date + interval '1 day') at time zone 'America/Chicago')`
                : lt(
                    requests.createdAt,
                    new Date(new Date(`${filters.to}T00:00:00Z`).getTime() + 86_400_000),
                  )
              : undefined,
            filters.category
              ? sql`exists (select 1 from ${items} where ${items.requestId} = ${requests.id} and ${items.categoryId} = ${filters.category})`
              : undefined,
            filters.reference
              ? eq(requests.requestNumber, BigInt(filters.reference.replace(/^AV-/i, "")))
              : undefined,
            filters.cursor
              ? or(
                  compare(requests.createdAt, new Date(filters.cursor.createdAt)),
                  and(
                    eq(requests.createdAt, new Date(filters.cursor.createdAt)),
                    compare(requests.id, filters.cursor.id),
                  ),
                )
              : undefined,
          ),
        )
        .orderBy(order(requests.createdAt), order(requests.id))
        .limit(filters.limit + 1);
      const page = rows.slice(0, filters.limit),
        ids = page.map((row) => row.id);
      const itemRows = ids.length
        ? await db
            .select({
              id: items.id,
              requestId: items.requestId,
              categoryId: items.categoryId,
              categoryName: categories.name,
            })
            .from(items)
            .innerJoin(categories, eq(items.categoryId, categories.id))
            .where(
              and(
                inArray(items.requestId, ids),
                principal.user.role === "technician"
                  ? technicianItemScope(principal.user.id, items.id)
                  : undefined,
              ),
            )
            .orderBy(asc(items.position))
        : [];
      const openIds = page.filter((row) => row.status !== "closed").map((row) => row.id);
      const nextVisits =
        ["technician", "customer"].includes(principal.user.role) && openIds.length
          ? await db
              .selectDistinctOn([serviceAssignments.requestId], {
                requestId: serviceAssignments.requestId,
                inspectionDate: inspectionDateSql,
                id: serviceAppointments.id,
              })
              .from(serviceAppointments)
              .innerJoin(
                serviceAssignments,
                eq(serviceAssignments.id, serviceAppointments.assignmentId),
              )
              .where(
                and(
                  inArray(serviceAssignments.requestId, openIds),
                  principal.user.role === "technician"
                    ? eq(serviceAssignments.technicianId, principal.user.id)
                    : undefined,
                  eq(serviceAssignments.status, "active"),
                  eq(serviceAppointments.status, "scheduled"),
                  gte(inspectionDateSql, serviceDate(new Date())),
                ),
              )
              .orderBy(
                asc(serviceAssignments.requestId),
                asc(inspectionDateSql),
                asc(serviceAppointments.id),
              )
          : [];
      const nextVisitByRequest = new Map(
        nextVisits.map((visit) => [
          visit.requestId,
          { inspectionDate: visit.inspectionDate, id: visit.id },
        ]),
      );
      const last = page.at(-1);
      return {
        requests: page.map((request) => ({
          request,
          ...(nextVisitByRequest.has(request.id)
            ? { nextVisit: nextVisitByRequest.get(request.id) }
            : {}),
          items: itemRows
            .filter((item) => item.requestId === request.id)
            .map(({ requestId: _requestId, ...item }) => item),
        })),
        nextCursor:
          rows.length > filters.limit && last ? encodeRequestCursor(last.createdAt, last.id) : null,
      };
    },
    async detail(principal, id) {
      requestReadRole(principal);
      const [row] = await db
        .select({
          request: requests,
          customer: {
            fullName: users.fullName,
            email: users.email,
            phone: users.phone,
            secondaryPhone: users.secondaryPhone,
          },
        })
        .from(requests)
        .innerJoin(users, eq(requests.customerId, users.id))
        .where(and(eq(requests.id, id), scope(principal)))
        .limit(1);
      if (!row) return null;
      const itemRows = await db
        .select({
          id: items.id,
          requestId: items.requestId,
          clientItemKey: items.clientItemKey,
          inspectionRequired: items.inspectionRequired,
          workStartedAt: items.workStartedAt,
          workEstimateId: items.workEstimateId,
          categoryId: items.categoryId,
          categoryName: categories.name,
          description: items.description,
          position: items.position,
          createdAt: items.createdAt,
          updatedAt: items.updatedAt,
        })
        .from(items)
        .innerJoin(categories, eq(items.categoryId, categories.id))
        .where(
          and(
            eq(items.requestId, id),
            principal.user.role === "technician"
              ? technicianItemScope(principal.user.id, items.id)
              : undefined,
          ),
        )
        .orderBy(asc(items.position));
      const attachmentRows = await db
        .select({
          id: attachments.id,
          requestId: attachments.requestId,
          requestItemId: attachments.requestItemId,
          mediaAssetId: attachments.mediaAssetId,
          originalFilename: attachments.originalFilename,
          position: attachments.position,
          createdAt: attachments.createdAt,
          mimeType: mediaAssets.mimeType,
          sizeBytes: mediaAssets.sizeBytes,
          resourceType: mediaAssets.resourceType,
        })
        .from(attachments)
        .innerJoin(mediaAssets, eq(attachments.mediaAssetId, mediaAssets.id))
        .where(and(eq(attachments.requestId, id), eq(mediaAssets.status, "ready")))
        .orderBy(asc(attachments.position));
      const eventRows = await db
        .select()
        .from(events)
        .where(
          and(
            eq(events.requestId, id),
            sql`${events.eventType} not in ('report_draft_saved', 'estimate_draft_saved', 'service_plan_updated')`,
            principal.user.role === "technician"
              ? or(
                  inArray(events.eventType, [
                    "submitted",
                    "review_started",
                    "repair_started",
                    "request_closed",
                    "parts_ready",
                    "estimate_approved",
                  ]),
                  sql`exists (select 1 from ${serviceAssignments} where ${serviceAssignments.id} = ${events.assignmentId} and ${serviceAssignments.technicianId} = ${principal.user.id} and ${serviceAssignments.status} = 'active')`,
                )
              : undefined,
          ),
        )
        .orderBy(asc(events.requestVersion));
      const assignmentRows = await readAssignmentViews(
        db,
        principal,
        eq(serviceAssignments.requestId, id),
        200,
        0,
        cloudName,
      );
      const actorIds = [
        ...new Set(eventRows.flatMap((event) => (event.actorUserId ? [event.actorUserId] : []))),
      ];
      const actors =
        principal.user.role === "staff" && actorIds.length
          ? await db
              .select({ id: users.id, name: users.fullName, publicId: mediaAssets.publicId })
              .from(users)
              .leftJoin(
                mediaAssets,
                and(
                  eq(mediaAssets.id, users.avatarAssetId),
                  eq(mediaAssets.uploadedBy, users.id),
                  eq(mediaAssets.status, "ready"),
                  eq(mediaAssets.resourceType, "image"),
                  eq(mediaAssets.deliveryType, "upload"),
                ),
              )
              .where(inArray(users.id, actorIds))
          : [];
      const actorsById = new Map(actors.map((actor) => [actor.id, actor]));
      return {
        ...row,
        items: itemRows,
        attachments: attachmentRows,
        events: eventRows.map((event) => {
          const actor = event.actorUserId ? actorsById.get(event.actorUserId) : undefined;
          return {
            ...event,
            ...(principal.user.role === "staff"
              ? {
                  actorName: actor?.name ?? (event.actorUserId ? "Former team member" : "System"),
                  actorAvatarUrl: avatarUrl(cloudName, actor?.publicId ?? null),
                }
              : {}),
          };
        }),
        assignments: assignmentRows,
      };
    },
    async summary(principal, includeAnalytics = false) {
      requestReadRole(principal);
      // Keep the correlated query as a query builder so Drizzle preserves its join qualifiers.
      // Inlining Column objects in a single-table SELECT expression strips their table names.
      const upcomingVisit = db
        .select({ id: serviceAppointments.id })
        .from(serviceAppointments)
        .innerJoin(serviceAssignments, eq(serviceAssignments.id, serviceAppointments.assignmentId))
        .where(
          and(
            eq(serviceAssignments.requestId, requests.id),
            eq(serviceAssignments.status, "active"),
            eq(serviceAppointments.status, "scheduled"),
            gte(inspectionDateSql, serviceDate(new Date())),
          ),
        );
      const [counts] = await db
        .select({
          total: sql<number>`count(*)`.mapWith(Number),
          submitted: sql<number>`count(*) filter (where ${requests.status} = 'submitted')`.mapWith(
            Number,
          ),
          underReview:
            sql<number>`count(*) filter (where ${requests.status} = 'under_review')`.mapWith(
              Number,
            ),
          highPriority: sql<number>`count(*) filter (where ${requests.priority} = 'high')`.mapWith(
            Number,
          ),
          completed: sql<number>`count(*) filter (where ${requests.status} = 'closed')`.mapWith(
            Number,
          ),
          scheduled:
            sql<number>`count(*) filter (where ${requests.status} <> 'closed' and exists (${upcomingVisit}))`.mapWith(
              Number,
            ),
          reviewing:
            sql<number>`count(*) filter (where ${requests.status} in ('under_review', 'inspection_review', 'completion_review'))`.mapWith(
              Number,
            ),
        })
        .from(requests)
        .where(scope(principal));
      if (principal.user.role === "admin" && includeAnalytics) {
        return { ...counts, analytics: await readAdminRequestAnalytics(db, cloudName) };
      }
      if (principal.user.role === "staff" && includeAnalytics) {
        return { ...counts, staffOverview: await readStaffOverview(db, cloudName) };
      }
      if (principal.user.role !== "customer") return counts;
      const [nextVisit] = await db
        .select({
          id: serviceAppointments.id,
          requestId: requests.id,
          inspectionDate: inspectionDateSql,
          services: sql<
            string[]
          >`array(select ${categories.name} from ${items} inner join ${categories} on ${categories.id} = ${items.categoryId} inner join ${serviceAssignmentItems} on ${serviceAssignmentItems.requestItemId} = ${items.id} where ${items.requestId} = ${requests.id} and ${serviceAssignmentItems.assignmentId} = ${serviceAssignments.id} and ${serviceAssignmentItems.releasedAt} is null order by ${items.position})`,
        })
        .from(serviceAppointments)
        .innerJoin(serviceAssignments, eq(serviceAssignments.id, serviceAppointments.assignmentId))
        .innerJoin(requests, eq(requests.id, serviceAssignments.requestId))
        .where(
          and(
            scope(principal),
            ne(requests.status, "closed"),
            eq(serviceAssignments.status, "active"),
            eq(serviceAppointments.status, "scheduled"),
            gte(inspectionDateSql, serviceDate(new Date())),
          ),
        )
        .orderBy(asc(inspectionDateSql), asc(serviceAppointments.id))
        .limit(1);
      return { ...counts, nextVisit: nextVisit ?? null };
    },
    async review(principal, id, expectedVersion, priority, now) {
      await db.transaction(async (tx) => {
        await lockRequestActor(tx, principal, "staff", now);
        const [row] = await tx.select().from(requests).where(eq(requests.id, id)).for("update");
        if (!row) throw new AppError(404, "REQUEST_NOT_FOUND", "This request is not available.");
        if (row.status !== "submitted" || row.version !== expectedVersion)
          throw new AppError(
            409,
            "REQUEST_CHANGED",
            "This request changed. Refresh its details before continuing.",
          );
        const nextPriority = priority ?? row.priority;
        await tx
          .update(requests)
          .set({
            status: "under_review",
            priority: nextPriority,
            version: row.version + 1,
            updatedAt: now,
          })
          .where(eq(requests.id, id));
        await tx.insert(events).values({
          requestId: id,
          requestVersion: row.version + 1,
          eventType: "review_started",
          fromStatus: row.status,
          toStatus: "under_review",
          fromPriority: row.priority,
          toPriority: nextPriority,
          actorUserId: principal.user.id,
          actorRole: "staff",
          details: { actorName: principal.user.fullName },
          createdAt: now,
        });
      });
    },
    async attachment(principal, requestId, attachmentId) {
      requestReadRole(principal);
      const [row] = await db
        .select({ asset: mediaAssets, filename: attachments.originalFilename })
        .from(attachments)
        .innerJoin(requests, eq(attachments.requestId, requests.id))
        .innerJoin(mediaAssets, eq(attachments.mediaAssetId, mediaAssets.id))
        .where(
          and(
            eq(attachments.id, attachmentId),
            eq(requests.id, requestId),
            scope(principal),
            eq(mediaAssets.status, "ready"),
            eq(mediaAssets.deliveryType, "authenticated"),
          ),
        )
        .limit(1);
      return row ?? null;
    },
  };
}
