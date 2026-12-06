import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  varchar,
  smallint,
  unique,
  index,
  foreignKey,
  check,
} from "drizzle-orm/pg-core";
import { serviceRequests } from "./serviceRequests.js";
import { serviceRequestItems } from "./serviceRequestItems.js";
import { mediaAssets } from "./mediaAssets.js";
import { created } from "./columns.js";

export const serviceRequestAttachments = pgTable(
  "service_request_attachments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => serviceRequests.id, { onDelete: "restrict" }),
    requestItemId: uuid("request_item_id"),
    mediaAssetId: uuid("media_asset_id")
      .notNull()
      .unique()
      .references(() => mediaAssets.id, { onDelete: "restrict" }),
    originalFilename: varchar("original_filename", { length: 255 }).notNull(),
    position: smallint("position").notNull(),
    createdAt: created(),
  },
  (t) => [
    foreignKey({
      name: "request_attachment_item_fk",
      columns: [t.requestId, t.requestItemId],
      foreignColumns: [serviceRequestItems.requestId, serviceRequestItems.id],
    }).onDelete("restrict"),
    unique("request_attachments_position_unique").on(t.requestId, t.position),
    index("request_attachments_item_idx").on(t.requestId, t.requestItemId),
    check(
      "request_attachments_shape",
      sql`${t.position} between 0 and 5 and length(btrim(${t.originalFilename})) > 0`,
    ),
  ],
);
