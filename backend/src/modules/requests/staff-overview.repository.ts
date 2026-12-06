import { and, asc, desc, eq, inArray, ne, or, sql } from "drizzle-orm";
import type { Database } from "../../db/index.js";
import {
  serviceRequests as requests,
  serviceRequestItems as items,
  serviceCategories as categories,
  serviceAssignments as assignments,
  serviceAppointments as appointments,
  serviceReports as reports,
  serviceRequestEvents as events,
  users,
  mediaAssets,
} from "../../db/schema/index.js";
import { inspectionDateSql, serviceDate } from "../assignments/inspection-date.js";
import { avatarUrl } from "../../services/media/cloudinary.service.js";
import { readStaffTrends } from "./staff-trends.repository.js";

export async function readStaffOverview(db: Database, cloudName?: string) {
  const today = serviceDate(new Date());
  const unassigned = sql<boolean>`not exists (select 1 from ${assignments} where ${assignments.requestId} = ${requests.id} and ${assignments.status} = 'active')`;
  const actionStatuses = [
    "submitted",
    "under_review",
    "inspection_review",
    "ready_for_estimate",
    "estimate_changes_requested",
    "completion_review",
    "completion_issue_reported",
    "ready_to_close",
    "ready_for_repair",
  ] as const;
  const projection = {
    id: requests.id,
    number: requests.requestNumber,
    customer: users.fullName,
    status: requests.status,
    priority: requests.priority,
    createdAt: requests.createdAt,
    unassigned,
    services: sql<
      string[]
    >`array(select ${categories.name} from ${items} inner join ${categories} on ${categories.id} = ${items.categoryId} where ${items.requestId} = ${requests.id} order by ${items.position})`,
  };
  const [totals, reportCounts, visitCounts, queue, recent, activity, technicians] =
    await Promise.all([
      db
        .select({
          newRequests:
            sql<number>`count(*) filter (where ${requests.status} = 'submitted')`.mapWith(Number),
          unassigned:
            sql<number>`count(*) filter (where ${requests.status} <> 'closed' and ${unassigned})`.mapWith(
              Number,
            ),
        })
        .from(requests)
        .innerJoin(users, eq(users.id, requests.customerId)),
      db
        .select({ count: sql<number>`count(*)`.mapWith(Number) })
        .from(reports)
        .innerJoin(requests, eq(requests.id, reports.requestId))
        .innerJoin(assignments, eq(assignments.id, reports.assignmentId))
        .where(
          and(
            eq(reports.status, "submitted"),
            eq(assignments.status, "active"),
            ne(requests.status, "closed"),
            sql`(${reports.kind} <> 'inspection' or exists (select 1 from service_assignment_items scope inner join service_request_items item on item.id = scope.request_item_id where scope.assignment_id = ${reports.assignmentId} and scope.released_at is null and item.inspection_required = true))`,
            sql`not exists (select 1 from service_reports newer where newer.assignment_id = ${reports.assignmentId} and newer.kind = ${reports.kind} and newer.revision > ${reports.revision})`,
          ),
        ),
      db
        .select({ count: sql<number>`count(*)`.mapWith(Number) })
        .from(appointments)
        .innerJoin(assignments, eq(assignments.id, appointments.assignmentId))
        .innerJoin(requests, eq(requests.id, assignments.requestId))
        .where(
          and(
            eq(inspectionDateSql, today),
            eq(appointments.status, "scheduled"),
            eq(assignments.status, "active"),
            ne(requests.status, "closed"),
          ),
        ),
      db
        .select(projection)
        .from(requests)
        .innerJoin(users, eq(users.id, requests.customerId))
        .where(
          and(
            ne(requests.status, "closed"),
            or(inArray(requests.status, [...actionStatuses]), unassigned),
          ),
        )
        .orderBy(
          sql`case when ${requests.priority} = 'high' then 0 else 1 end`,
          asc(requests.createdAt),
          asc(requests.id),
        )
        .limit(8),
      db
        .select(projection)
        .from(requests)
        .innerJoin(users, eq(users.id, requests.customerId))
        .orderBy(desc(requests.createdAt), desc(requests.id))
        .limit(5),
      db
        .select({
          id: events.id,
          requestId: events.requestId,
          actorName: users.fullName,
          publicId: mediaAssets.publicId,
          type: events.eventType,
          createdAt: events.createdAt,
        })
        .from(events)
        .innerJoin(users, eq(users.id, events.actorUserId))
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
          inArray(events.eventType, [
            "submitted",
            "review_started",
            "assignment_created",
            "appointment_scheduled",
            "inspection_submitted",
            "completion_submitted",
            "estimate_sent",
            "estimate_approved",
            "repair_started",
            "customer_completion_confirmed",
          ]),
        )
        .orderBy(desc(events.createdAt), desc(events.id))
        .limit(5),
      db
        .select({
          id: users.id,
          fullName: users.fullName,
          publicId: mediaAssets.publicId,
          requests: sql<
            { id: string; reference: string }[]
          >`jsonb_agg(distinct jsonb_build_object('id', ${requests.id}, 'reference', 'AV-' || lpad(${requests.requestNumber}::text, greatest(6, length(${requests.requestNumber}::text)), '0')))`,
          count: sql<number>`count(distinct ${assignments.id})`.mapWith(Number),
        })
        .from(assignments)
        .innerJoin(users, eq(users.id, assignments.technicianId))
        .innerJoin(requests, eq(requests.id, assignments.requestId))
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
        .where(and(eq(assignments.status, "active"), ne(requests.status, "closed")))
        .groupBy(users.id, users.fullName, mediaAssets.publicId)
        .orderBy(desc(sql`count(distinct ${assignments.id})`), asc(users.fullName))
        .limit(5),
    ]);
  const serialize = (row: (typeof queue)[number]) => {
    const { number, ...rest } = row;
    return {
      ...rest,
      reference: `AV-${number.toString().padStart(6, "0")}`,
      createdAt: row.createdAt.toISOString(),
    };
  };
  return {
    ...(await readStaffTrends(db, today)),
    today,
    counts: { ...totals[0], reports: reportCounts[0].count, todayVisits: visitCounts[0].count },
    queue: queue.map(serialize),
    recent: recent.map(serialize),
    technicians: technicians.map(({ publicId, ...technician }) => ({
      ...technician,
      avatarUrl: avatarUrl(cloudName, publicId),
    })),
    activity: activity.map(({ publicId, createdAt, ...event }) => ({
      ...event,
      actorAvatarUrl: avatarUrl(cloudName, publicId),
      createdAt: createdAt.toISOString(),
    })),
  };
}
