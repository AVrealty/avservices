import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  integer,
  timestamp,
  index,
  unique,
  uniqueIndex,
  check,
} from "drizzle-orm/pg-core";
import { serviceRequests } from "./serviceRequests.js";
import { users } from "./users.js";
import { assignmentStatus } from "./requestEnums.js";
import { created, updated } from "./columns.js";

export const serviceAssignments = pgTable(
  "service_assignments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => serviceRequests.id, { onDelete: "restrict" }),
    technicianId: uuid("technician_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    assignedBy: uuid("assigned_by").references(() => users.id, { onDelete: "set null" }),
    status: assignmentStatus("status").notNull().default("active"),
    version: integer("version").notNull().default(1),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    endedBy: uuid("ended_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [
    unique("assignments_parent_id_unique").on(t.requestId, t.id),
    uniqueIndex("assignments_current_technician_unique")
      .on(t.requestId, t.technicianId)
      .where(sql`${t.status} = 'active'`),
    index("assignments_technician_status_created_idx").on(
      t.technicianId,
      t.status,
      t.createdAt.desc(),
      t.id.desc(),
    ),
    index("assignments_request_status_idx").on(t.requestId, t.status),
    index("assignments_assigned_by_idx").on(t.assignedBy),
    index("assignments_ended_by_idx").on(t.endedBy),
    check(
      "assignments_shape",
      sql`${t.version} > 0 and ((${t.status} = 'active' and ${t.endedAt} is null and ${t.endedBy} is null) or (${t.status} = 'ended' and ${t.endedAt} is not null and ${t.endedAt} >= ${t.createdAt}))`,
    ),
  ],
);
