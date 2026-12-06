import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  varchar,
  text,
  unique,
  check,
  boolean,
  timestamp,
} from "drizzle-orm/pg-core";
import { authProvider } from "./enums.js";
import { created, updated } from "./columns.js";
import { users } from "./users.js";

export const authIdentities = pgTable(
  "auth_identities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    provider: authProvider("provider").notNull(),
    providerSubject: varchar("provider_subject", { length: 255 }),
    passwordHash: text("password_hash"),
    mustChangePassword: boolean("must_change_password").notNull().default(false),
    temporaryPasswordExpiresAt: timestamp("temporary_password_expires_at", { withTimezone: true }),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [
    check(
      "identities_temporary_password_shape",
      sql`(${t.mustChangePassword} = false AND ${t.temporaryPasswordExpiresAt} IS NULL) OR (${t.provider} = 'password' AND ${t.mustChangePassword} = true AND ${t.temporaryPasswordExpiresAt} IS NOT NULL)`,
    ),
    unique("identities_user_provider_unique").on(t.userId, t.provider),
    unique("identities_provider_subject_unique").on(t.provider, t.providerSubject),
    check(
      "identities_provider_shape",
      sql`(
    ${t.provider} = 'password' AND ${t.passwordHash} IS NOT NULL AND length(btrim(${t.passwordHash})) > 0 AND ${t.providerSubject} IS NULL
  ) OR (
    ${t.provider} = 'google' AND ${t.providerSubject} IS NOT NULL AND length(btrim(${t.providerSubject})) > 0 AND ${t.passwordHash} IS NULL
  )`,
    ),
  ],
);
