import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  varchar,
  integer,
  timestamp,
  uniqueIndex,
  index,
  check,
} from "drizzle-orm/pg-core";
import { serviceRequests } from "./serviceRequests.js";
import { notificationKind, notificationStatus } from "./requestEnums.js";
import { created, updated } from "./columns.js";
import { serviceRequestEvents } from "./serviceRequestEvents.js";

export const notificationOutbox = pgTable(
  "notification_outbox",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => serviceRequests.id, { onDelete: "restrict" }),
    kind: notificationKind("kind").notNull(),
    eventId: uuid("event_id").references(() => serviceRequestEvents.id, { onDelete: "restrict" }),
    recipientEmail: varchar("recipient_email", { length: 254 }).notNull(),
    channel: varchar("channel", { length: 5 }).notNull().default("email"),
    status: notificationStatus("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    lockToken: uuid("lock_token"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    lastErrorCode: varchar("last_error_code", { length: 100 }),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [
    uniqueIndex("notification_legacy_recipient_unique")
      .on(t.requestId, t.kind, t.recipientEmail, t.channel)
      .where(sql`${t.eventId} is null`),
    uniqueIndex("notification_event_recipient_unique")
      .on(t.eventId, t.kind, t.recipientEmail, t.channel)
      .where(sql`${t.eventId} is not null`),
    index("notification_due_idx").on(t.status, t.nextAttemptAt, t.id),
    check("notification_channel", sql`${t.channel} in ('email', 'sms')`),
    index("notification_lease_idx")
      .on(t.lockedUntil)
      .where(sql`${t.status} = 'processing'`),
    check(
      "notification_shape",
      sql`${t.attempts} >= 0 and (${t.status} <> 'sent' or ${t.sentAt} is not null) and (${t.status} <> 'processing' or (${t.lockToken} is not null and ${t.lockedUntil} is not null))`,
    ),
  ],
);
