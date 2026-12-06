import { sql } from "drizzle-orm";
import { serviceAppointments } from "../../db/schema/serviceAppointments.js";

// Old time-window appointments remain readable in their original local date.
export const inspectionDateSql = sql<string>`coalesce(${serviceAppointments.inspectionDate}, (${serviceAppointments.startsAt} at time zone ${serviceAppointments.timezone})::date)`;

export function serviceDate(now: Date, timezone = "America/Chicago") {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(now)
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function savedInspectionDate(visit: {
  inspectionDate: string | null;
  startsAt: Date | null;
  timezone: string | null;
}) {
  if (visit.inspectionDate) return visit.inspectionDate;
  if (visit.startsAt && visit.timezone) return serviceDate(visit.startsAt, visit.timezone);
  throw new Error("Appointment has no inspection date");
}
