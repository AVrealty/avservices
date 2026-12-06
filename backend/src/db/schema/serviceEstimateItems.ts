import { sql } from "drizzle-orm";
import { pgTable, uuid, integer, varchar, unique, check } from "drizzle-orm/pg-core";
import { serviceEstimates } from "./serviceEstimates.js";

export const serviceEstimateItems = pgTable(
  "service_estimate_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    estimateId: uuid("estimate_id")
      .notNull()
      .references(() => serviceEstimates.id, { onDelete: "restrict" }),
    description: varchar("description", { length: 300 }).notNull(),
    quantity: integer("quantity").notNull(),
    unitCents: integer("unit_cents").notNull(),
    position: integer("position").notNull(),
  },
  (t) => [
    unique("estimate_items_position_unique").on(t.estimateId, t.position),
    check(
      "estimate_items_shape",
      sql`length(btrim(${t.description})) > 0 and ${t.quantity} between 1 and 1000 and ${t.unitCents} between 0 and 100000000 and ${t.position} between 0 and 49`,
    ),
  ],
);
