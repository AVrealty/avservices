import { and, asc, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import type { Database } from "../../db/index.js";
import {
  serviceRequests,
  serviceRequestItems,
  serviceCategories,
  serviceRequestEvents,
  users,
  mediaAssets,
} from "../../db/schema/index.js";
import { avatarUrl } from "../../services/media/cloudinary.service.js";

export async function readAdminRequestAnalytics(
  db: Database,
  cloudName?: string,
  now = new Date(),
) {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 29));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  const requestDay = sql<string>`to_char(${serviceRequests.createdAt} at time zone 'UTC', 'YYYY-MM-DD')`;
  const closedDay = sql<string>`to_char(${serviceRequestEvents.createdAt} at time zone 'UTC', 'YYYY-MM-DD')`;
  const serviceCount = sql<number>`count(distinct ${serviceRequests.id})`.mapWith(Number);
  const [created, closed, services, recentActivity] = await Promise.all([
    db
      .select({ date: requestDay, count: sql<number>`count(*)`.mapWith(Number) })
      .from(serviceRequests)
      .where(and(gte(serviceRequests.createdAt, start), lt(serviceRequests.createdAt, end)))
      .groupBy(requestDay)
      .orderBy(asc(requestDay)),
    db
      .select({
        date: closedDay,
        count: sql<number>`count(distinct ${serviceRequestEvents.requestId})`.mapWith(Number),
      })
      .from(serviceRequestEvents)
      .where(
        and(
          eq(serviceRequestEvents.eventType, "request_closed"),
          gte(serviceRequestEvents.createdAt, start),
          lt(serviceRequestEvents.createdAt, end),
        ),
      )
      .groupBy(closedDay)
      .orderBy(asc(closedDay)),
    db
      .select({ id: serviceCategories.id, name: serviceCategories.name, count: serviceCount })
      .from(serviceRequestItems)
      .innerJoin(serviceRequests, eq(serviceRequests.id, serviceRequestItems.requestId))
      .innerJoin(serviceCategories, eq(serviceCategories.id, serviceRequestItems.categoryId))
      .where(and(gte(serviceRequests.createdAt, start), lt(serviceRequests.createdAt, end)))
      .groupBy(serviceCategories.id, serviceCategories.name)
      .orderBy(desc(serviceCount), asc(serviceCategories.name)),
    db
      .select({
        id: serviceRequestEvents.id,
        requestId: serviceRequestEvents.requestId,
        actorName: users.fullName,
        avatarPublicId: mediaAssets.publicId,
        type: serviceRequestEvents.eventType,
        createdAt: serviceRequestEvents.createdAt,
      })
      .from(serviceRequestEvents)
      .innerJoin(users, eq(users.id, serviceRequestEvents.actorUserId))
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
      .where(
        inArray(serviceRequestEvents.eventType, [
          "submitted",
          "review_started",
          "assignment_created",
          "assignment_reassigned",
          "appointment_scheduled",
          "appointment_rescheduled",
          "inspection_submitted",
          "completion_submitted",
          "estimate_sent",
          "estimate_approved",
          "repair_started",
          "customer_completion_confirmed",
          "customer_completion_issue_reported",
        ]),
      )
      .orderBy(desc(serviceRequestEvents.createdAt), desc(serviceRequestEvents.id))
      .limit(5),
  ]);
  const createdByDay = new Map(created.map((row) => [row.date, row.count]));
  const closedByDay = new Map(closed.map((row) => [row.date, row.count]));
  return {
    days: 30,
    timezone: "UTC",
    services,
    recentActivity: recentActivity.map(({ avatarPublicId, ...event }) => ({
      ...event,
      actorAvatarUrl: avatarUrl(cloudName, avatarPublicId),
      createdAt: event.createdAt.toISOString(),
    })),
    trend: Array.from({ length: 30 }, (_, index) => {
      const date = new Date(start.getTime() + index * 86_400_000).toISOString().slice(0, 10);
      return { date, created: createdByDay.get(date) ?? 0, closed: closedByDay.get(date) ?? 0 };
    }),
  };
}
