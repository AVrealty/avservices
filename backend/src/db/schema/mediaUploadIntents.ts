import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  text,
  varchar,
  bigint,
  timestamp,
  unique,
  index,
  check,
} from "drizzle-orm/pg-core";
import { users } from "./users.js";
import { mediaAssets } from "./mediaAssets.js";
import { serviceAssignments } from "./serviceAssignments.js";
import { requestResourceType, uploadIntentState } from "./requestEnums.js";
import { created, updated } from "./columns.js";

export const mediaUploadIntents = pgTable(
  "media_upload_intents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    uploadedBy: uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }),
    draftKey: uuid("draft_key").notNull(),
    purpose: varchar("purpose", { length: 20 }).notNull().default("intake"),
    assignmentId: uuid("assignment_id").references(() => serviceAssignments.id, {
      onDelete: "restrict",
    }),
    clientFileKey: uuid("client_file_key").notNull(),
    publicId: text("public_id").notNull().unique(),
    resourceType: requestResourceType("resource_type").notNull(),
    originalFilename: varchar("original_filename", { length: 255 }).notNull(),
    declaredMimeType: varchar("declared_mime_type", { length: 100 }).notNull(),
    declaredSizeBytes: bigint("declared_size_bytes", { mode: "number" }).notNull(),
    state: uploadIntentState("state").notNull().default("issued"),
    mediaAssetId: uuid("media_asset_id")
      .unique()
      .references(() => mediaAssets.id, { onDelete: "restrict" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    nextCleanupAt: timestamp("next_cleanup_at", { withTimezone: true }).notNull(),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [
    unique("upload_intent_file_unique").on(t.uploadedBy, t.draftKey, t.clientFileKey),
    index("upload_intent_cleanup_idx").on(t.state, t.nextCleanupAt, t.id),
    index("upload_intent_assignment_idx").on(t.assignmentId),
    check(
      "upload_intent_purpose_shape",
      sql`(${t.purpose} = 'intake' and ${t.assignmentId} is null) or (${t.purpose} = 'report' and ${t.assignmentId} is not null)`,
    ),
    check(
      "upload_intent_shape",
      sql`${t.declaredSizeBytes} > 0 and ${t.expiresAt} > ${t.createdAt} and (${t.state} not in ('ready','attached') or ${t.mediaAssetId} is not null)`,
    ),
  ],
);
