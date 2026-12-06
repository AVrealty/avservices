import { sql } from "drizzle-orm";
import { pgTable, uuid, varchar, timestamp, index, check, boolean } from "drizzle-orm/pg-core";
import { created } from "./columns.js";
import { users } from "./users.js";

export const authSessions = pgTable(
  "auth_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    passwordChangeOnly: boolean("password_change_only").notNull().default(false),
    createdAt: created(),
  },
  (t) => [
    index("sessions_user_idx").on(t.userId),
    index("sessions_expiry_idx").on(t.expiresAt),
    check("sessions_valid_lifetime", sql`${t.expiresAt} > ${t.createdAt}`),
    check("sessions_hash_shape", sql`${t.tokenHash} ~ '^[0-9a-f]{64}$'`),
  ],
);
