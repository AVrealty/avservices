import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  integer,
  varchar,
  unique,
  check,
  index,
  timestamp,
} from "drizzle-orm/pg-core";
import { serviceEstimates } from "./serviceEstimates.js";
import { serviceRequestItems } from "./serviceRequestItems.js";
import { users } from "./users.js";

export const serviceEstimateParts = pgTable(
  "service_estimate_parts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    estimateId: uuid("estimate_id")
      .notNull()
      .references(() => serviceEstimates.id, { onDelete: "restrict" }),
    description: varchar("description", { length: 300 }).notNull(),
    requestItemId: uuid("request_item_id").references(() => serviceRequestItems.id, {
      onDelete: "restrict",
    }),
    readyAt: timestamp("ready_at", { withTimezone: true }),
    readyBy: uuid("ready_by").references(() => users.id, { onDelete: "set null" }),
    quantity: integer("quantity").notNull(),
    position: integer("position").notNull(),
  },
  (t) => [
    unique("estimate_parts_position_unique").on(t.estimateId, t.position),
    index("estimate_parts_request_item_idx").on(t.requestItemId),
    index("estimate_parts_ready_by_idx").on(t.readyBy),
    check(
      "estimate_parts_shape",
      sql`length(btrim(${t.description})) > 0 and ${t.quantity} between 1 and 1000 and ${t.position} between 0 and 49`,
    ),
  ],
);
