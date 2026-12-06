import { pgTable, uuid, foreignKey, unique, index } from "drizzle-orm/pg-core";
import { serviceReports } from "./serviceReports.js";
import { serviceRequestItems } from "./serviceRequestItems.js";

export const serviceReportItems = pgTable(
  "service_report_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id").notNull(),
    reportId: uuid("report_id").notNull(),
    requestItemId: uuid("request_item_id").notNull(),
  },
  (t) => [
    unique("report_items_unique").on(t.reportId, t.requestItemId),
    index("report_items_parent_item_idx").on(t.requestId, t.requestItemId),
    foreignKey({
      name: "report_items_report_fk",
      columns: [t.requestId, t.reportId],
      foreignColumns: [serviceReports.requestId, serviceReports.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "report_items_item_fk",
      columns: [t.requestId, t.requestItemId],
      foreignColumns: [serviceRequestItems.requestId, serviceRequestItems.id],
    }).onDelete("restrict"),
  ],
);
