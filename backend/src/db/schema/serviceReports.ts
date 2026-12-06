import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  integer,
  text,
  date,
  timestamp,
  unique,
  uniqueIndex,
  index,
  check,
  foreignKey,
} from "drizzle-orm/pg-core";
import { serviceRequests } from "./serviceRequests.js";
import { serviceAssignments } from "./serviceAssignments.js";
import { serviceAppointments } from "./serviceAppointments.js";
import { serviceEstimates } from "./serviceEstimates.js";
import { users } from "./users.js";
import { reportKind, reportStatus, reportOutcome } from "./workEnums.js";
import { created, updated } from "./columns.js";

export const serviceReports = pgTable(
  "service_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => serviceRequests.id, { onDelete: "restrict" }),
    assignmentId: uuid("assignment_id").notNull(),
    appointmentId: uuid("appointment_id").references(() => serviceAppointments.id, {
      onDelete: "restrict",
    }),
    estimateId: uuid("estimate_id"),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    kind: reportKind("kind").notNull(),
    revision: integer("revision").notNull(),
    version: integer("version").notNull().default(1),
    status: reportStatus("status").notNull().default("draft"),
    outcome: reportOutcome("outcome").notNull().default("completed"),
    actualDate: date("actual_date", { mode: "string" }).notNull(),
    findings: text("findings").notNull().default(""),
    recommendations: text("recommendations").notNull().default(""),
    parts: text("parts").notNull().default(""),
    reviewNote: text("review_note"),
    customerSummary: text("customer_summary"),
    reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [
    foreignKey({
      name: "reports_assignment_parent_fk",
      columns: [t.requestId, t.assignmentId],
      foreignColumns: [serviceAssignments.requestId, serviceAssignments.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "reports_estimate_parent_fk",
      columns: [t.requestId, t.estimateId],
      foreignColumns: [serviceEstimates.requestId, serviceEstimates.id],
    }).onDelete("restrict"),
    unique("reports_parent_id_unique").on(t.requestId, t.id),
    unique("reports_revision_unique").on(t.assignmentId, t.kind, t.revision),
    uniqueIndex("reports_one_draft_unique")
      .on(t.assignmentId, t.kind)
      .where(sql`${t.status} = 'draft'`),
    index("reports_review_queue_idx").on(t.kind, t.status, t.createdAt.desc(), t.id.desc()),
    index("reports_request_idx").on(t.requestId, t.kind),
    index("reports_author_idx").on(t.authorId),
    index("reports_appointment_idx").on(t.appointmentId),
    index("reports_estimate_idx").on(t.estimateId),
    index("reports_reviewed_by_idx").on(t.reviewedBy),
    check(
      "reports_shape",
      sql`${t.revision} > 0 and ${t.version} > 0 and length(${t.findings}) <= 4000 and length(${t.recommendations}) <= 4000 and length(${t.parts}) <= 2000 and (${t.reviewNote} is null or length(${t.reviewNote}) <= 2000) and ((${t.kind} = 'inspection' and ${t.appointmentId} is not null and ${t.estimateId} is null) or (${t.kind} = 'completion' and ${t.appointmentId} is null and ${t.estimateId} is not null)) and (${t.status} = 'draft' or (${t.submittedAt} is not null and length(btrim(${t.findings})) > 0)) and (${t.status} not in ('accepted','changes_requested') or ${t.reviewedAt} is not null)`,
    ),
    check(
      "reports_customer_summary_shape",
      sql`${t.customerSummary} is null or (${t.kind} = 'completion' and length(btrim(${t.customerSummary})) between 1 and 2000)`,
    ),
  ],
);
