import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  text,
  varchar,
  unique,
  index,
  foreignKey,
  check,
} from "drizzle-orm/pg-core";
import { serviceAssignments } from "./serviceAssignments.js";
import { users } from "./users.js";
import { userRole } from "./enums.js";
import { created } from "./columns.js";

export const assignmentMessages = pgTable(
  "assignment_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id").notNull(),
    assignmentId: uuid("assignment_id").notNull(),
    senderId: uuid("sender_id").references(() => users.id, { onDelete: "set null" }),
    senderName: varchar("sender_name", { length: 150 }).notNull(),
    senderRole: userRole("sender_role").notNull(),
    body: text("body").notNull(),
    operationKey: uuid("operation_key").notNull(),
    payloadHash: varchar("payload_hash", { length: 64 }).notNull(),
    createdAt: created(),
  },
  (t) => [
    foreignKey({
      name: "messages_assignment_parent_fk",
      columns: [t.requestId, t.assignmentId],
      foreignColumns: [serviceAssignments.requestId, serviceAssignments.id],
    }).onDelete("restrict"),
    unique("messages_sender_operation_unique").on(t.senderId, t.operationKey),
    index("messages_assignment_created_idx").on(t.assignmentId, t.createdAt.desc(), t.id.desc()),
    index("messages_sender_idx").on(t.senderId),
    check(
      "messages_shape",
      sql`length(btrim(${t.body})) between 1 and 2000 and ${t.senderRole} in ('staff','technician') and ${t.payloadHash} ~ '^[0-9a-f]{64}$'`,
    ),
  ],
);
