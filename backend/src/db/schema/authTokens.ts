import { sql } from "drizzle-orm";
import { pgTable, uuid, varchar, timestamp, uniqueIndex, index, check } from "drizzle-orm/pg-core";
import { authTokenPurpose } from "./enums.js";
import { created } from "./columns.js";
import { users } from "./users.js";

export const authTokens = pgTable(
  "auth_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    purpose: authTokenPurpose("purpose").notNull(),
    tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: created(),
  },
  (t) => [
    index("tokens_user_purpose_idx").on(t.userId, t.purpose),
    index("tokens_expiry_idx").on(t.expiresAt),
    uniqueIndex("tokens_one_outstanding_idx")
      .on(t.userId, t.purpose)
      .where(sql`${t.consumedAt} IS NULL AND ${t.revokedAt} IS NULL`),
    check("tokens_valid_lifetime", sql`${t.expiresAt} > ${t.createdAt}`),
    check("tokens_hash_shape", sql`${t.tokenHash} ~ '^[0-9a-f]{64}$'`),
  ],
);
