CREATE TYPE "public"."appointment_status" AS ENUM('scheduled', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."assignment_status" AS ENUM('active', 'ended');--> statement-breakpoint
ALTER TYPE "public"."request_notification_kind" ADD VALUE 'technician_assignment';--> statement-breakpoint
ALTER TYPE "public"."request_notification_kind" ADD VALUE 'technician_assignment_ended';--> statement-breakpoint
ALTER TYPE "public"."request_notification_kind" ADD VALUE 'technician_appointment';--> statement-breakpoint
ALTER TYPE "public"."request_notification_kind" ADD VALUE 'customer_appointment';--> statement-breakpoint
ALTER TYPE "public"."notification_status" ADD VALUE 'superseded';--> statement-breakpoint
ALTER TYPE "public"."request_event_type" ADD VALUE 'assignment_created';--> statement-breakpoint
ALTER TYPE "public"."request_event_type" ADD VALUE 'assignment_changed';--> statement-breakpoint
ALTER TYPE "public"."request_event_type" ADD VALUE 'assignment_reassigned';--> statement-breakpoint
ALTER TYPE "public"."request_event_type" ADD VALUE 'assignment_ended';--> statement-breakpoint
ALTER TYPE "public"."request_event_type" ADD VALUE 'appointment_scheduled';--> statement-breakpoint
ALTER TYPE "public"."request_event_type" ADD VALUE 'appointment_rescheduled';--> statement-breakpoint
ALTER TYPE "public"."request_event_type" ADD VALUE 'appointment_cancelled';--> statement-breakpoint
ALTER TYPE "public"."request_status" ADD VALUE 'assigned';--> statement-breakpoint
ALTER TYPE "public"."request_status" ADD VALUE 'inspection_scheduled';--> statement-breakpoint
CREATE TABLE "service_assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"technician_id" uuid NOT NULL,
	"assigned_by" uuid,
	"status" "assignment_status" DEFAULT 'active' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"ended_at" timestamp with time zone,
	"ended_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assignments_parent_id_unique" UNIQUE("request_id","id"),
	CONSTRAINT "assignments_shape" CHECK ("service_assignments"."version" > 0 and (("service_assignments"."status" = 'active' and "service_assignments"."ended_at" is null and "service_assignments"."ended_by" is null) or ("service_assignments"."status" = 'ended' and "service_assignments"."ended_at" is not null and "service_assignments"."ended_at" >= "service_assignments"."created_at")))
);
--> statement-breakpoint
CREATE TABLE "service_assignment_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"assignment_id" uuid NOT NULL,
	"request_item_id" uuid NOT NULL,
	"released_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assignment_items_release_shape" CHECK ("service_assignment_items"."released_at" is null or "service_assignment_items"."released_at" >= "service_assignment_items"."created_at")
);
--> statement-breakpoint
CREATE TABLE "service_appointments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"assignment_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"timezone" varchar(64) NOT NULL,
	"status" "appointment_status" DEFAULT 'scheduled' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"cancelled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "appointments_shape" CHECK ("service_appointments"."version" > 0 and "service_appointments"."ends_at" > "service_appointments"."starts_at" and length(btrim("service_appointments"."timezone")) > 0 and (("service_appointments"."status" = 'scheduled' and "service_appointments"."cancelled_at" is null) or ("service_appointments"."status" = 'cancelled' and "service_appointments"."cancelled_at" is not null)))
);
--> statement-breakpoint
ALTER TABLE "notification_outbox" DROP CONSTRAINT "notification_request_recipient_unique";--> statement-breakpoint
ALTER TABLE "service_request_events" ADD COLUMN "assignment_id" uuid;--> statement-breakpoint
ALTER TABLE "service_request_events" ADD COLUMN "appointment_id" uuid;--> statement-breakpoint
ALTER TABLE "service_request_events" ADD COLUMN "operation_key" uuid;--> statement-breakpoint
ALTER TABLE "service_request_events" ADD COLUMN "payload_hash" varchar(64);--> statement-breakpoint
ALTER TABLE "service_request_events" ADD COLUMN "details" jsonb;--> statement-breakpoint
ALTER TABLE "notification_outbox" ADD COLUMN "event_id" uuid;--> statement-breakpoint
ALTER TABLE "service_assignments" ADD CONSTRAINT "service_assignments_request_id_service_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."service_requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_assignments" ADD CONSTRAINT "service_assignments_technician_id_users_id_fk" FOREIGN KEY ("technician_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_assignments" ADD CONSTRAINT "service_assignments_assigned_by_users_id_fk" FOREIGN KEY ("assigned_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_assignments" ADD CONSTRAINT "service_assignments_ended_by_users_id_fk" FOREIGN KEY ("ended_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_assignment_items" ADD CONSTRAINT "assignment_items_assignment_fk" FOREIGN KEY ("request_id","assignment_id") REFERENCES "public"."service_assignments"("request_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_assignment_items" ADD CONSTRAINT "assignment_items_request_item_fk" FOREIGN KEY ("request_id","request_item_id") REFERENCES "public"."service_request_items"("request_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_appointments" ADD CONSTRAINT "service_appointments_assignment_id_service_assignments_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "public"."service_assignments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_appointments" ADD CONSTRAINT "service_appointments_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_appointments" ADD CONSTRAINT "service_appointments_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "assignments_current_technician_unique" ON "service_assignments" USING btree ("request_id","technician_id") WHERE "service_assignments"."status" = 'active';--> statement-breakpoint
CREATE INDEX "assignments_technician_status_created_idx" ON "service_assignments" USING btree ("technician_id","status","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "assignments_request_status_idx" ON "service_assignments" USING btree ("request_id","status");--> statement-breakpoint
CREATE INDEX "assignments_assigned_by_idx" ON "service_assignments" USING btree ("assigned_by");--> statement-breakpoint
CREATE INDEX "assignments_ended_by_idx" ON "service_assignments" USING btree ("ended_by");--> statement-breakpoint
CREATE UNIQUE INDEX "assignment_items_current_item_unique" ON "service_assignment_items" USING btree ("request_item_id") WHERE "service_assignment_items"."released_at" is null;--> statement-breakpoint
CREATE INDEX "assignment_items_assignment_release_idx" ON "service_assignment_items" USING btree ("assignment_id","released_at");--> statement-breakpoint
CREATE INDEX "assignment_items_parent_assignment_idx" ON "service_assignment_items" USING btree ("request_id","assignment_id");--> statement-breakpoint
CREATE INDEX "appointments_assignment_status_start_idx" ON "service_appointments" USING btree ("assignment_id","status","starts_at");--> statement-breakpoint
CREATE INDEX "appointments_status_start_idx" ON "service_appointments" USING btree ("status","starts_at","id");--> statement-breakpoint
CREATE INDEX "appointments_created_by_idx" ON "service_appointments" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "appointments_updated_by_idx" ON "service_appointments" USING btree ("updated_by");--> statement-breakpoint
ALTER TABLE "service_request_events" ADD CONSTRAINT "service_request_events_assignment_id_service_assignments_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "public"."service_assignments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_request_events" ADD CONSTRAINT "service_request_events_appointment_id_service_appointments_id_fk" FOREIGN KEY ("appointment_id") REFERENCES "public"."service_appointments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_outbox" ADD CONSTRAINT "notification_outbox_event_id_service_request_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."service_request_events"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "request_events_assignment_idx" ON "service_request_events" USING btree ("assignment_id");--> statement-breakpoint
CREATE INDEX "request_events_appointment_idx" ON "service_request_events" USING btree ("appointment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "request_events_operation_unique" ON "service_request_events" USING btree ("request_id","operation_key") WHERE "service_request_events"."operation_key" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "notification_legacy_recipient_unique" ON "notification_outbox" USING btree ("request_id","kind","recipient_email") WHERE "notification_outbox"."event_id" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "notification_event_recipient_unique" ON "notification_outbox" USING btree ("event_id","kind","recipient_email") WHERE "notification_outbox"."event_id" is not null;--> statement-breakpoint
ALTER TABLE "service_request_events" ADD CONSTRAINT "request_events_operation_shape" CHECK (("service_request_events"."operation_key" is null and "service_request_events"."payload_hash" is null) or ("service_request_events"."operation_key" is not null and "service_request_events"."payload_hash" is not null and "service_request_events"."payload_hash" ~ '^[0-9a-f]{64}$'));