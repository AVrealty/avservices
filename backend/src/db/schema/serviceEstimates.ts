import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  integer,
  text,
  varchar,
  timestamp,
  unique,
  uniqueIndex,
  index,
  check,
} from "drizzle-orm/pg-core";
import { serviceRequests } from "./serviceRequests.js";
import { users } from "./users.js";
import { estimateStatus } from "./workEnums.js";
import { created, updated } from "./columns.js";

export const serviceEstimates = pgTable(
  "service_estimates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => serviceRequests.id, { onDelete: "restrict" }),
    revision: integer("revision").notNull(),
    version: integer("version").notNull().default(1),
    status: estimateStatus("status").notNull().default("draft"),
    scope: text("scope").notNull(),
    notes: text("notes").notNull().default(""),
    currency: varchar("currency", { length: 3 }).notNull().default("USD"),
    totalCents: integer("total_cents").notNull(),
    inspectionHash: varchar("inspection_hash", { length: 64 }).notNull(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decisionNote: text("decision_note"),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [
    unique("estimates_request_revision_unique").on(t.requestId, t.revision),
    unique("estimates_parent_id_unique").on(t.requestId, t.id),
    uniqueIndex("estimates_current_draft_unique")
      .on(t.requestId)
      .where(sql`${t.status} = 'draft'`),
    index("estimates_status_created_idx").on(t.status, t.createdAt.desc(), t.id.desc()),
    index("estimates_created_by_idx").on(t.createdBy),
    check(
      "estimates_shape",
      sql`${t.revision} > 0 and ${t.version} > 0 and ${t.totalCents} between 0 and 100000000 and ${t.currency} = 'USD' and length(btrim(${t.scope})) between 1 and 4000 and length(${t.notes}) <= 2000 and ${t.inspectionHash} ~ '^[0-9a-f]{64}$' and (${t.status} = 'draft' or ${t.sentAt} is not null) and (${t.status} not in ('accepted','changes_requested') or ${t.decidedAt} is not null)`,
    ),
  ],
);
