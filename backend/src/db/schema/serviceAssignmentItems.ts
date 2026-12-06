import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  timestamp,
  foreignKey,
  index,
  uniqueIndex,
  check,
} from "drizzle-orm/pg-core";
import { serviceAssignments } from "./serviceAssignments.js";
import { serviceRequestItems } from "./serviceRequestItems.js";
import { created } from "./columns.js";

export const serviceAssignmentItems = pgTable(
  "service_assignment_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id").notNull(),
    assignmentId: uuid("assignment_id").notNull(),
    requestItemId: uuid("request_item_id").notNull(),
    releasedAt: timestamp("released_at", { withTimezone: true }),
    createdAt: created(),
  },
  (t) => [
    foreignKey({
      name: "assignment_items_assignment_fk",
      columns: [t.requestId, t.assignmentId],
      foreignColumns: [serviceAssignments.requestId, serviceAssignments.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "assignment_items_request_item_fk",
      columns: [t.requestId, t.requestItemId],
      foreignColumns: [serviceRequestItems.requestId, serviceRequestItems.id],
    }).onDelete("restrict"),
    uniqueIndex("assignment_items_current_item_unique")
      .on(t.requestItemId)
      .where(sql`${t.releasedAt} is null`),
    index("assignment_items_assignment_release_idx").on(t.assignmentId, t.releasedAt),
    index("assignment_items_parent_assignment_idx").on(t.requestId, t.assignmentId),
    check(
      "assignment_items_release_shape",
      sql`${t.releasedAt} is null or ${t.releasedAt} >= ${t.createdAt}`,
    ),
  ],
);
