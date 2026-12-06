import { pgTable, uuid } from "drizzle-orm/pg-core";
import { technicianStatus } from "./enums.js";
import { created, updated } from "./columns.js";
import { users } from "./users.js";

export const technicianProfiles = pgTable("technician_profiles", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "restrict" }),
  status: technicianStatus("status").notNull().default("unverified"),
  createdAt: created(),
  updatedAt: updated(),
});
