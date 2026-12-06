import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  integer,
  varchar,
  text,
  timestamp,
  check,
  uniqueIndex,
  foreignKey,
} from "drizzle-orm/pg-core";
import { serviceRequests } from "./serviceRequests.js";
import { serviceEstimates } from "./serviceEstimates.js";
import { users } from "./users.js";
import { created } from "./columns.js";

export const servicePayments = pgTable(
  "service_payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => serviceRequests.id, { onDelete: "restrict" }),
    estimateId: uuid("estimate_id").notNull(),
    method: varchar("method", { length: 10 }).notNull().$type<"stripe" | "cash">(),
    status: varchar("status", { length: 10 }).notNull().$type<"pending" | "expired" | "paid">(),
    amountCents: integer("amount_cents").notNull(),
    currency: varchar("currency", { length: 3 }).notNull().default("USD"),
    sessionId: text("session_id"),
    confirmedBy: uuid("confirmed_by").references(() => users.id, { onDelete: "set null" }),
    receivedBy: text("received_by"),
    note: text("note").notNull().default(""),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    createdAt: created(),
  },
  (t) => [
    foreignKey({
      columns: [t.requestId, t.estimateId],
      foreignColumns: [serviceEstimates.requestId, serviceEstimates.id],
    }).onDelete("restrict"),
    uniqueIndex("payments_active_request_unique")
      .on(t.requestId)
      .where(sql`${t.status} in ('pending','paid')`),
    uniqueIndex("payments_session_unique").on(t.sessionId),
    check(
      "payments_shape",
      sql`${t.method} in ('stripe','cash') and ${t.status} in ('pending','expired','paid') and ${t.amountCents} between 0 and 100000000 and ${t.currency} = 'USD' and (${t.status} = 'paid') = (${t.paidAt} is not null) and (${t.method} <> 'cash' or (${t.status} = 'paid' and ${t.receivedBy} is not null and length(btrim(${t.receivedBy})) between 1 and 150)) and (${t.method} <> 'stripe' or ${t.status} <> 'paid' or ${t.sessionId} is not null) and length(${t.note}) <= 2000`,
    ),
  ],
);
