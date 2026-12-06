import { and, eq, gte, lte, ne, sql } from "drizzle-orm";
import type { Database } from "../../db/index.js";
import {
  serviceRequests as requests,
  serviceRequestEvents as events,
  serviceAppointments as appointments,
  serviceAssignments as assignments,
} from "../../db/schema/index.js";
import { inspectionDateSql } from "../assignments/inspection-date.js";

export async function readStaffTrends(db: Database, today: string) {
  const dateAt = (offset: number) => {
    const date = new Date(`${today}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + offset);
    return date.toISOString().slice(0, 10);
  };
  const start = dateAt(-29);
  const createdDate = sql<string>`to_char(${requests.createdAt} at time zone 'America/Chicago', 'YYYY-MM-DD')`;
  const closedDate = sql<string>`to_char(${events.createdAt} at time zone 'America/Chicago', 'YYYY-MM-DD')`;
  const [received, closed, visits] = await Promise.all([
    db
      .select({ date: createdDate, count: sql<number>`count(*)`.mapWith(Number) })
      .from(requests)
      .where(and(gte(createdDate, start), lte(createdDate, today)))
      .groupBy(createdDate),
    db
      .select({
        date: closedDate,
        count: sql<number>`count(distinct ${events.requestId})`.mapWith(Number),
      })
      .from(events)
      .where(
        and(eq(events.eventType, "request_closed"), gte(closedDate, start), lte(closedDate, today)),
      )
      .groupBy(closedDate),
    db
      .select({
        date: sql<string>`${inspectionDateSql}::text`,
        count: sql<number>`count(*)`.mapWith(Number),
      })
      .from(appointments)
      .innerJoin(assignments, eq(assignments.id, appointments.assignmentId))
      .innerJoin(requests, eq(requests.id, assignments.requestId))
      .where(
        and(
          eq(appointments.status, "scheduled"),
          eq(assignments.status, "active"),
          ne(requests.status, "closed"),
          gte(inspectionDateSql, today),
          lte(inspectionDateSql, dateAt(6)),
        ),
      )
      .groupBy(inspectionDateSql),
  ]);
  const receivedMap = new Map(received.map((row) => [row.date, row.count]));
  const closedMap = new Map(closed.map((row) => [row.date, row.count]));
  const visitMap = new Map(visits.map((row) => [row.date, row.count]));
  return {
    trend: Array.from({ length: 30 }, (_, index) => {
      const date = dateAt(index - 29);
      return { date, created: receivedMap.get(date) ?? 0, closed: closedMap.get(date) ?? 0 };
    }),
    scheduledVisits: Array.from({ length: 7 }, (_, index) => {
      const date = dateAt(index);
      return { date, count: visitMap.get(date) ?? 0 };
    }),
  };
}
