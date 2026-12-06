import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  bigint,
  text,
  varchar,
  char,
  doublePrecision,
  integer,
  unique,
  index,
  check,
} from "drizzle-orm/pg-core";
import { users } from "./users.js";
import { created, updated } from "./columns.js";
import { requestStatus, requestPriority, requestTiming } from "./requestEnums.js";

export const serviceRequests = pgTable(
  "service_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestNumber: bigint("request_number", { mode: "bigint" })
      .generatedAlwaysAsIdentity()
      .notNull()
      .unique(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    description: text("description"),
    notes: text("notes"),
    streetAddress: varchar("street_address", { length: 250 }).notNull(),
    city: varchar("city", { length: 100 }).notNull(),
    stateCode: char("state_code", { length: 2 }).notNull().default("TX"),
    countryCode: char("country_code", { length: 2 }).notNull().default("US"),
    postalCode: varchar("postal_code", { length: 10 }).notNull(),
    latitude: doublePrecision("latitude").notNull(),
    longitude: doublePrecision("longitude").notNull(),
    locationAccuracyMeters: doublePrecision("location_accuracy_meters"),
    preferredTiming: requestTiming("preferred_timing"),
    priority: requestPriority("priority").notNull().default("normal"),
    status: requestStatus("status").notNull().default("submitted"),
    version: integer("version").notNull().default(1),
    submissionKey: uuid("submission_key").notNull(),
    payloadHash: varchar("payload_hash", { length: 64 }).notNull(),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [
    unique("requests_customer_submission_unique").on(t.customerId, t.submissionKey),
    index("requests_customer_created_idx").on(t.customerId, t.createdAt.desc(), t.id.desc()),
    index("requests_status_created_idx").on(t.status, t.createdAt.desc(), t.id.desc()),
    index("requests_created_idx").on(t.createdAt.desc(), t.id.desc()),
    index("requests_priority_created_idx").on(t.priority, t.createdAt.desc(), t.id.desc()),
    check(
      "requests_text_shape",
      sql`length(btrim(${t.streetAddress})) > 0 and length(btrim(${t.city})) > 0 and (${t.description} is null or (length(btrim(${t.description})) > 0 and length(${t.description}) <= 2000)) and (${t.notes} is null or length(${t.notes}) <= 2000)`,
    ),
    check(
      "requests_location_shape",
      sql`${t.latitude} between -90 and 90 and ${t.longitude} between -180 and 180 and (${t.locationAccuracyMeters} is null or (${t.locationAccuracyMeters} >= 0 and ${t.locationAccuracyMeters} < 'Infinity'::float8))`,
    ),
    check("requests_zip_shape", sql`${t.postalCode} ~ '^[0-9]{5}(-[0-9]{4})?$'`),
    check("requests_version_hash", sql`${t.version} > 0 and ${t.payloadHash} ~ '^[0-9a-f]{64}$'`),
  ],
);
