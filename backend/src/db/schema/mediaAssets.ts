import { sql } from "drizzle-orm";
import { pgTable, uuid, varchar, text, timestamp, bigint, index, check } from "drizzle-orm/pg-core";
import { mediaAssetStatus } from "./enums.js";
import { created } from "./columns.js";
import { users } from "./users.js";

export const mediaAssets = pgTable(
  "media_assets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    uploadedBy: uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }),
    cloudinaryAssetId: text("cloudinary_asset_id").notNull().unique(),
    publicId: text("public_id").notNull(),
    resourceType: varchar("resource_type", { length: 30 }).notNull(),
    deliveryType: varchar("delivery_type", { length: 30 }).notNull(),
    mimeType: varchar("mime_type", { length: 100 }).notNull(),
    sizeBytes: bigint("size_bytes", { mode: "bigint" }).notNull(),
    status: mediaAssetStatus("status").notNull().default("ready"),
    createdAt: created(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    index("media_uploader_idx").on(t.uploadedBy),
    check("media_positive_size", sql`${t.sizeBytes} > 0`),
    check(
      "media_deletion_state",
      sql`(${t.status} = 'deleted' AND ${t.deletedAt} IS NOT NULL) OR (${t.status} <> 'deleted' AND ${t.deletedAt} IS NULL)`,
    ),
  ],
);
