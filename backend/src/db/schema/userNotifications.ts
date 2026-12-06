import { sql } from "drizzle-orm";
import { pgTable, uuid, varchar, timestamp, unique, index, check } from "drizzle-orm/pg-core";
import { users } from "./users.js";
import { serviceRequests } from "./serviceRequests.js";
import { serviceAssignments } from "./serviceAssignments.js";
import { created } from "./columns.js";

export const userNotifications = pgTable(
  "user_notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    requestId: uuid("request_id")
      .notNull()
      .references(() => serviceRequests.id, { onDelete: "restrict" }),
    assignmentId: uuid("assignment_id").references(() => serviceAssignments.id, {
      onDelete: "restrict",
    }),
    sourceKey: varchar("source_key", { length: 150 }).notNull(),
    title: varchar("title", { length: 150 }).notNull(),
    body: varchar("body", { length: 300 }).notNull(),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: created(),
  },
  (t) => [
    unique("notifications_user_source_unique").on(t.userId, t.sourceKey),
    index("notifications_user_created_idx").on(t.userId, t.createdAt.desc(), t.id.desc()),
    index("notifications_unread_idx")
      .on(t.userId, t.createdAt.desc())
      .where(sql`${t.readAt} is null`),
    index("notifications_request_idx").on(t.requestId),
    index("notifications_assignment_idx").on(t.assignmentId),
    check(
      "notifications_text_shape",
      sql`length(btrim(${t.title})) > 0 and length(btrim(${t.body})) > 0`,
    ),
  ],
);
