import { pgEnum } from "drizzle-orm/pg-core";

export const reportKind = pgEnum("service_report_kind", ["inspection", "completion"]);
export const reportStatus = pgEnum("service_report_status", [
  "draft",
  "submitted",
  "changes_requested",
  "accepted",
]);
export const reportOutcome = pgEnum("service_report_outcome", ["completed", "unable"]);
export const estimateStatus = pgEnum("service_estimate_status", [
  "draft",
  "sent",
  "accepted",
  "changes_requested",
  "superseded",
]);
