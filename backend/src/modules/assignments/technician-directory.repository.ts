import { and, asc, eq, gte, inArray, lte, ne, sql } from "drizzle-orm";
import type { Database } from "../../db/index.js";
import {
  users,
  serviceAssignments as assignments,
  serviceAppointments as appointments,
  serviceRequests as requests,
  serviceReports as reports,
} from "../../db/schema/index.js";
import { inspectionDateSql, serviceDate } from "./inspection-date.js";
import type { TechnicianView } from "./assignments.types.js";

export async function readTechnicianProfiles(db: Database, ids: string[], now: Date) {
  const profiles = new Map<string, NonNullable<TechnicianView["profile"]>>();
  if (!ids.length) return profiles;
  const rankedVisits = db
    .select({
      technicianId: assignments.technicianId,
      id: sql<string>`${appointments.id}`.as("visit_id"),
      requestId: sql<string>`${requests.id}`.as("visit_request_id"),
      requestNumber: requests.requestNumber,
      city: requests.city,
      inspectionDate: sql<string>`${inspectionDateSql}::text`.as("visit_date"),
      position:
        sql<number>`row_number() over (partition by ${assignments.technicianId} order by ${inspectionDateSql}, ${appointments.id})`.as(
          "visit_position",
        ),
    })
    .from(appointments)
    .innerJoin(assignments, eq(assignments.id, appointments.assignmentId))
    .innerJoin(requests, eq(requests.id, assignments.requestId))
    .where(
      and(
        inArray(assignments.technicianId, ids),
        eq(assignments.status, "active"),
        eq(appointments.status, "scheduled"),
        ne(requests.status, "closed"),
        gte(inspectionDateSql, serviceDate(now)),
      ),
    )
    .as("ranked_visits");
  const [contacts, completions, visits] = await Promise.all([
    db
      .select({
        id: users.id,
        email: users.email,
        phone: users.phone,
        secondaryPhone: users.secondaryPhone,
      })
      .from(users)
      .where(inArray(users.id, ids)),
    db
      .select({
        technicianId: assignments.technicianId,
        total: sql<number>`count(distinct ${requests.id})`.mapWith(Number),
      })
      .from(reports)
      .innerJoin(assignments, eq(assignments.id, reports.assignmentId))
      .innerJoin(requests, eq(requests.id, assignments.requestId))
      .where(
        and(
          inArray(assignments.technicianId, ids),
          eq(requests.status, "closed"),
          eq(reports.kind, "completion"),
          eq(reports.status, "accepted"),
          eq(reports.outcome, "completed"),
          eq(reports.authorId, assignments.technicianId),
        ),
      )
      .groupBy(assignments.technicianId),
    db
      .select()
      .from(rankedVisits)
      .where(lte(rankedVisits.position, 3))
      .orderBy(asc(rankedVisits.technicianId), asc(rankedVisits.position)),
  ]);
  for (const contact of contacts) {
    profiles.set(contact.id, {
      email: contact.email,
      phone: contact.phone,
      secondaryPhone: contact.secondaryPhone,
      completedRequests: completions.find((row) => row.technicianId === contact.id)?.total ?? 0,
      nextVisits: visits
        .filter((visit) => visit.technicianId === contact.id)
        .map((visit) => ({
          id: visit.id,
          requestId: visit.requestId,
          reference: `AV-${visit.requestNumber.toString().padStart(6, "0")}`,
          city: visit.city,
          inspectionDate: visit.inspectionDate,
        })),
    });
  }
  return profiles;
}
