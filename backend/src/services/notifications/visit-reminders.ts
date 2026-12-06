import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import type { Database } from "../../db/index.js";
import {
  notificationOutbox,
  serviceAppointments as visits,
  serviceAssignments as assignments,
  serviceRequests as requests,
  serviceRequestEvents as events,
  users,
} from "../../db/schema/index.js";
import { visitReminderAt } from "./workflow-emails.js";
import { notificationJobs } from "./notification-jobs.js";

export async function queueUpcomingVisitReminders(db: Database, now = new Date()) {
  // The bounded date window also covers visits booked before reminders were introduced.
  const upcoming = await db
    .select({ visit: visits, request: requests, technicianId: assignments.technicianId })
    .from(visits)
    .innerJoin(assignments, eq(assignments.id, visits.assignmentId))
    .innerJoin(requests, eq(requests.id, assignments.requestId))
    .where(
      and(
        eq(visits.status, "scheduled"),
        eq(assignments.status, "active"),
        ne(requests.status, "closed"),
        sql`coalesce(${visits.inspectionDate}, (${visits.startsAt} at time zone ${visits.timezone})::date)
        between (${now.toISOString()}::timestamptz at time zone 'America/Chicago')::date
        and ((${now.toISOString()}::timestamptz at time zone 'America/Chicago')::date + 1)`,
      ),
    );
  for (const { visit, request, technicianId } of upcoming) {
    const due = visit.startsAt
      ? new Date(visit.startsAt.getTime() - 24 * 60 * 60_000)
      : visit.inspectionDate
        ? visitReminderAt(visit.inspectionDate)
        : null;
    if (!due || due > now || (visit.startsAt && visit.startsAt <= now)) continue;
    const [event] = await db
      .select()
      .from(events)
      .where(
        and(
          eq(events.appointmentId, visit.id),
          inArray(events.eventType, [
            "appointment_scheduled",
            "appointment_rescheduled",
            "appointment_cancelled",
          ]),
        ),
      )
      .orderBy(desc(events.requestVersion))
      .limit(1);
    if (!event || event.eventType === "appointment_cancelled") continue;
    // A just-booked visit already has an immediate confirmation email.
    if (event.createdAt >= due) continue;
    const recipients = await db
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(
        and(
          eq(users.accountStatus, "active"),
          inArray(users.id, [request.customerId, technicianId]),
        ),
      );
    if (recipients.length)
      await db
        .insert(notificationOutbox)
        .values(
          notificationJobs(
            recipients.map((recipient) => ({
              requestId: request.id,
              eventId: event.id,
              kind:
                recipient.id === request.customerId
                  ? ("customer_visit_reminder" as const)
                  : ("technician_visit_reminder" as const),
              recipientEmail: recipient.email,
              nextAttemptAt: now,
              createdAt: now,
              updatedAt: now,
            })),
          ),
        )
        .onConflictDoNothing();
  }
}
