import { pgTable, uuid, integer, unique, check, varchar, boolean } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { serviceReports } from "./serviceReports.js";
import { mediaAssets } from "./mediaAssets.js";
import { created } from "./columns.js";

export const serviceReportAttachments = pgTable(
  "service_report_attachments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reportId: uuid("report_id")
      .notNull()
      .references(() => serviceReports.id, { onDelete: "restrict" }),
    mediaAssetId: uuid("media_asset_id")
      .notNull()
      .unique()
      .references(() => mediaAssets.id, { onDelete: "restrict" }),
    filename: varchar("filename", { length: 255 }).notNull(),
    customerVisible: boolean("customer_visible").notNull().default(false),
    position: integer("position").notNull(),
    createdAt: created(),
  },
  (t) => [
    unique("report_attachments_position_unique").on(t.reportId, t.position),
    check("report_attachments_position_shape", sql`${t.position} between 0 and 5`),
  ],
);
