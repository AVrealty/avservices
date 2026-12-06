import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  varchar,
  text,
  smallint,
  unique,
  index,
  check,
  boolean,
  timestamp,
  foreignKey,
} from "drizzle-orm/pg-core";
import { serviceRequests } from "./serviceRequests.js";
import { serviceCategories } from "./serviceCategories.js";
import { created, updated } from "./columns.js";
import { serviceEstimates } from "./serviceEstimates.js";

export const serviceRequestItems = pgTable(
  "service_request_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => serviceRequests.id, { onDelete: "restrict" }),
    clientItemKey: uuid("client_item_key").notNull().defaultRandom(),
    categoryId: varchar("category_id", { length: 50 })
      .notNull()
      .references(() => serviceCategories.id, { onDelete: "restrict" }),
    description: text("description"),
    inspectionRequired: boolean("inspection_required").notNull().default(true),
    workStartedAt: timestamp("work_started_at", { withTimezone: true }),
    workEstimateId: uuid("work_estimate_id"),
    position: smallint("position").notNull(),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [
    unique("request_items_key_unique").on(t.requestId, t.clientItemKey),
    unique("request_items_position_unique").on(t.requestId, t.position),
    unique("request_items_parent_id_unique").on(t.requestId, t.id),
    index("request_items_category_idx").on(t.categoryId, t.requestId),
    index("request_items_work_estimate_idx").on(t.workEstimateId),
    foreignKey({
      name: "request_items_work_estimate_fk",
      columns: [t.requestId, t.workEstimateId],
      foreignColumns: [serviceEstimates.requestId, serviceEstimates.id],
    }).onDelete("restrict"),
    check(
      "request_items_work_shape",
      sql`(${t.workStartedAt} is null) = (${t.workEstimateId} is null)`,
    ),
    check(
      "request_items_shape",
      sql`${t.position} >= 0 and (${t.description} is null or (length(btrim(${t.description})) > 0 and length(${t.description}) <= 2000))`,
    ),
  ],
);
