import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../../db/index.js";
import {
  notificationOutbox,
  serviceRequestEvents as events,
  serviceAssignments as assignments,
  serviceAssignmentItems as scopes,
  serviceAppointments as appointments,
  users,
  technicianProfiles,
} from "../../db/schema/index.js";

export async function notificationCurrent(
  db: Database,
  job: typeof notificationOutbox.$inferSelect,
) {
  if (!job.eventId) return true;
  const [event] = await db
    .select()
    .from(events)
    .where(and(eq(events.id, job.eventId), eq(events.requestId, job.requestId)));
  if (!event) return false;
  if (
    event.appointmentId &&
    (job.kind.includes("appointment") || job.kind.endsWith("visit_reminder"))
  ) {
    const [latest] = await db
      .select({ id: events.id })
      .from(events)
      .where(
        and(
          eq(events.appointmentId, event.appointmentId),
          inArray(events.eventType, [
            "appointment_scheduled",
            "appointment_rescheduled",
            "appointment_cancelled",
          ]),
        ),
      )
      .orderBy(desc(events.requestVersion))
      .limit(1);
    if (latest?.id !== event.id) return false;
    const [visit] = await db
      .select({ status: appointments.status, assignmentStatus: assignments.status })
      .from(appointments)
      .innerJoin(assignments, eq(assignments.id, appointments.assignmentId))
      .where(eq(appointments.id, event.appointmentId));
    if (
      !visit ||
      ((visit.status === "cancelled" || visit.assignmentStatus === "ended") &&
        event.eventType !== "appointment_cancelled")
    )
      return false;
  }
  if (job.kind.startsWith("technician_")) {
    let assignmentId = event.assignmentId;
    if (job.kind === "technician_assignment_ended" && event.details?.sourceAssignmentId) {
      const source = z.uuid().safeParse(event.details.sourceAssignmentId);
      if (!source.success) return false;
      assignmentId = source.data;
    }
    if (!assignmentId) return false;
    const [owner] = await db
      .select({ id: users.id })
      .from(assignments)
      .innerJoin(users, eq(users.id, assignments.technicianId))
      .leftJoin(technicianProfiles, eq(technicianProfiles.userId, users.id))
      .where(
        and(
          eq(assignments.id, assignmentId),
          eq(users.email, job.recipientEmail),
          eq(users.role, "technician"),
          eq(users.accountStatus, "active"),
          job.kind === "technician_assignment_ended"
            ? undefined
            : and(
                eq(technicianProfiles.status, "verified"),
                eq(assignments.status, "active"),
                sql`exists (select 1 from ${scopes} where ${scopes.assignmentId} = ${assignments.id} and ${scopes.releasedAt} is null)`,
              ),
        ),
      );
    if (!owner) return false;
  }
  return true;
}
