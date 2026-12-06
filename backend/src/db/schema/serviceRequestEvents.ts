import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  integer,
  varchar,
  jsonb,
  unique,
  uniqueIndex,
  index,
  check,
} from "drizzle-orm/pg-core";
import { serviceRequests } from "./serviceRequests.js";
import { users } from "./users.js";
import { userRole } from "./enums.js";
import { requestStatus, requestPriority, requestEventType } from "./requestEnums.js";
import { created } from "./columns.js";
import { serviceAssignments } from "./serviceAssignments.js";
import { serviceAppointments } from "./serviceAppointments.js";

export const serviceRequestEvents = pgTable(
  "service_request_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => serviceRequests.id, { onDelete: "restrict" }),
    requestVersion: integer("request_version").notNull(),
    eventType: requestEventType("event_type").notNull(),
    fromStatus: requestStatus("from_status"),
    toStatus: requestStatus("to_status").notNull(),
    fromPriority: requestPriority("from_priority"),
    toPriority: requestPriority("to_priority").notNull(),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    actorRole: userRole("actor_role").notNull(),
    assignmentId: uuid("assignment_id").references(() => serviceAssignments.id, {
      onDelete: "restrict",
    }),
    appointmentId: uuid("appointment_id").references(() => serviceAppointments.id, {
      onDelete: "restrict",
    }),
    operationKey: uuid("operation_key"),
    payloadHash: varchar("payload_hash", { length: 64 }),
    details: jsonb("details").$type<Record<string, unknown>>(),
    createdAt: created(),
  },
  (t) => [
    unique("request_events_version_unique").on(t.requestId, t.requestVersion),
    index("request_events_actor_idx").on(t.actorUserId),
    index("request_events_assignment_idx").on(t.assignmentId),
    index("request_events_appointment_idx").on(t.appointmentId),
    uniqueIndex("request_events_operation_unique")
      .on(t.requestId, t.operationKey)
      .where(sql`${t.operationKey} is not null`),
    check(
      "request_events_operation_shape",
      sql`(${t.operationKey} is null and ${t.payloadHash} is null) or (${t.operationKey} is not null and ${t.payloadHash} is not null and ${t.payloadHash} ~ '^[0-9a-f]{64}$')`,
    ),
    check("request_events_version_shape", sql`${t.requestVersion} > 0`),
  ],
);
