import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  varchar,
  text,
  unique,
  foreignKey,
  index,
  check,
} from "drizzle-orm/pg-core";
import { serviceReports } from "./serviceReports.js";
import { serviceRequestItems } from "./serviceRequestItems.js";
import { users } from "./users.js";
import { created } from "./columns.js";

export const serviceCompletionResponses = pgTable(
  "service_completion_responses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id").notNull(),
    requestItemId: uuid("request_item_id").notNull(),
    reportId: uuid("report_id").notNull(),
    customerId: uuid("customer_id").references(() => users.id, { onDelete: "set null" }),
    decision: varchar("decision", { length: 30 }).notNull(),
    note: text("note").notNull().default(""),
    createdAt: created(),
  },
  (t) => [
    unique("completion_responses_report_item_unique").on(t.reportId, t.requestItemId),
    foreignKey({
      name: "completion_responses_report_parent_fk",
      columns: [t.requestId, t.reportId],
      foreignColumns: [serviceReports.requestId, serviceReports.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "completion_responses_item_parent_fk",
      columns: [t.requestId, t.requestItemId],
      foreignColumns: [serviceRequestItems.requestId, serviceRequestItems.id],
    }).onDelete("restrict"),
    index("completion_responses_item_idx").on(t.requestId, t.requestItemId),
    index("completion_responses_customer_idx").on(t.customerId),
    check(
      "completion_responses_shape",
      sql`${t.decision} in ('confirmed','issue_reported') and length(${t.note}) <= 2000 and (${t.decision} <> 'issue_reported' or length(btrim(${t.note})) > 0)`,
    ),
  ],
);
