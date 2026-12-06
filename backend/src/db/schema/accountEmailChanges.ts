import { pgTable, uuid, varchar, timestamp, integer } from "drizzle-orm/pg-core";
import { users } from "./users.js";

// One outstanding, session-bound change per account. Codes are never stored raw.
export const accountEmailChanges = pgTable("account_email_changes", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  sessionId: uuid("session_id").notNull(),
  currentEmail: varchar("current_email", { length: 254 }).notNull(),
  newEmail: varchar("new_email", { length: 254 }).notNull(),
  currentCodeHash: varchar("current_code_hash", { length: 64 }).notNull(),
  newCodeHash: varchar("new_code_hash", { length: 64 }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
  sends: integer("sends").notNull(),
  attempts: integer("attempts").notNull().default(0),
});
