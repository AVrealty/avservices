import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  varchar,
  timestamp,
  check,
  index,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { userRole, accountStatus } from "./enums.js";
import { created, updated } from "./columns.js";
import { mediaAssets } from "./mediaAssets.js";

// Lazy, explicitly typed callbacks preserve circular user/media and self FKs.
export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fullName: varchar("full_name", { length: 150 }).notNull(),
    email: varchar("email", { length: 254 }).notNull().unique(),
    phone: varchar("phone", { length: 30 }),
    secondaryPhone: varchar("secondary_phone", { length: 30 }),
    avatarAssetId: uuid("avatar_asset_id").references((): AnyPgColumn => mediaAssets.id, {
      onDelete: "restrict",
    }),
    role: userRole("role").notNull(),
    accountStatus: accountStatus("account_status").notNull().default("active"),
    emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
    createdBy: uuid("created_by").references((): AnyPgColumn => users.id, { onDelete: "restrict" }),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [
    index("users_role_created_id_idx").on(t.role, t.createdAt, t.id),
    check("users_name_not_blank", sql`length(btrim(${t.fullName})) > 0`),
    check(
      "users_email_canonical",
      sql`${t.email} = lower(btrim(${t.email})) AND length(${t.email}) > 0`,
    ),
  ],
);
