import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  timestamp,
  varchar,
  integer,
  index,
  check,
  date,
} from "drizzle-orm/pg-core";
import { serviceAssignments } from "./serviceAssignments.js";
import { users } from "./users.js";
import { appointmentStatus } from "./requestEnums.js";
import { created, updated } from "./columns.js";

export const serviceAppointments = pgTable(
  "service_appointments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    assignmentId: uuid("assignment_id")
      .notNull()
      .references(() => serviceAssignments.id, { onDelete: "restrict" }),
    inspectionDate: date("inspection_date", { mode: "string" }),
    // Retain previously scheduled time windows without rewriting their history.
    startsAt: timestamp("starts_at", { withTimezone: true }),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    timezone: varchar("timezone", { length: 64 }),
    status: appointmentStatus("status").notNull().default("scheduled"),
    version: integer("version").notNull().default(1),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [
    index("appointments_assignment_status_date_idx").on(
      t.assignmentId,
      t.status,
      sql`coalesce(${t.inspectionDate}, (${t.startsAt} at time zone ${t.timezone})::date)`,
    ),
    index("appointments_status_date_idx").on(
      t.status,
      sql`coalesce(${t.inspectionDate}, (${t.startsAt} at time zone ${t.timezone})::date)`,
      t.id,
    ),
    index("appointments_created_by_idx").on(t.createdBy),
    index("appointments_updated_by_idx").on(t.updatedBy),
    check(
      "appointments_shape",
      sql`${t.version} > 0 and ((${t.inspectionDate} is not null and ${t.startsAt} is null and ${t.endsAt} is null and ${t.timezone} is null) or (${t.inspectionDate} is null and ${t.startsAt} is not null and ${t.endsAt} is not null and ${t.timezone} is not null and ${t.endsAt} > ${t.startsAt} and length(btrim(${t.timezone})) > 0)) and ((${t.status} = 'scheduled' and ${t.cancelledAt} is null) or (${t.status} = 'cancelled' and ${t.cancelledAt} is not null))`,
    ),
  ],
);
