ALTER TYPE "public"."request_notification_kind" ADD VALUE 'customer_assignment';--> statement-breakpoint
ALTER TYPE "public"."request_notification_kind" ADD VALUE 'customer_service_update';--> statement-breakpoint
ALTER TYPE "public"."request_notification_kind" ADD VALUE 'customer_payment_requested';--> statement-breakpoint
ALTER TYPE "public"."request_notification_kind" ADD VALUE 'staff_report_submitted';--> statement-breakpoint
ALTER TYPE "public"."request_notification_kind" ADD VALUE 'staff_completion_confirmed';--> statement-breakpoint
ALTER TYPE "public"."request_notification_kind" ADD VALUE 'staff_payment_confirmed';--> statement-breakpoint
ALTER TYPE "public"."request_notification_kind" ADD VALUE 'staff_parts_ready';--> statement-breakpoint
ALTER TYPE "public"."request_notification_kind" ADD VALUE 'staff_cash_reported';--> statement-breakpoint
ALTER TYPE "public"."request_event_type" ADD VALUE 'cash_payment_reported';--> statement-breakpoint
ALTER TYPE "public"."request_event_type" ADD VALUE 'customer_service_updated';--> statement-breakpoint
DROP INDEX "notification_legacy_recipient_unique";--> statement-breakpoint
DROP INDEX "notification_event_recipient_unique";--> statement-breakpoint
ALTER TABLE "notification_outbox" ADD COLUMN "channel" varchar(5) DEFAULT 'email' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "notification_legacy_recipient_unique" ON "notification_outbox" USING btree ("request_id","kind","recipient_email","channel") WHERE "notification_outbox"."event_id" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "notification_event_recipient_unique" ON "notification_outbox" USING btree ("event_id","kind","recipient_email","channel") WHERE "notification_outbox"."event_id" is not null;--> statement-breakpoint
ALTER TABLE "notification_outbox" ADD CONSTRAINT "notification_channel" CHECK ("notification_outbox"."channel" in ('email', 'sms'));