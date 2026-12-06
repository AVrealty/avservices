import { sql } from "drizzle-orm";
import { pgTable, varchar, boolean, smallint, check } from "drizzle-orm/pg-core";
import { created, updated } from "./columns.js";

export const serviceCategories = pgTable(
  "service_categories",
  {
    id: varchar("id", { length: 50 }).primaryKey(),
    name: varchar("name", { length: 100 }).notNull(),
    isActive: boolean("is_active").notNull().default(true),
    displayOrder: smallint("display_order").notNull().default(0),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [
    check(
      "service_category_shape",
      sql`${t.id} ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(btrim(${t.name})) > 0`,
    ),
  ],
);
