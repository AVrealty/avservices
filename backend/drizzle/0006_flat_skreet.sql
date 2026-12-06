CREATE TYPE "public"."service_estimate_status" AS ENUM('draft', 'sent', 'accepted', 'changes_requested', 'superseded');--> statement-breakpoint
CREATE TYPE "public"."service_report_kind" AS ENUM('inspection', 'completion');--> statement-breakpoint
CREATE TYPE "public"."service_report_outcome" AS ENUM('completed', 'unable');--> statement-breakpoint
CREATE TYPE "public"."service_report_status" AS ENUM('draft', 'submitted', 'changes_requested', 'accepted');--> statement-breakpoint
ALTER TYPE "public"."request_event_type" ADD VALUE 'report_draft_saved';--> statement-breakpoint
ALTER TYPE "public"."request_event_type" ADD VALUE 'inspection_submitted';--> statement-breakpoint
ALTER TYPE "public"."request_event_type" ADD VALUE 'completion_submitted';--> statement-breakpoint
ALTER TYPE "public"."request_event_type" ADD VALUE 'report_accepted';--> statement-breakpoint
ALTER TYPE "public"."request_event_type" ADD VALUE 'report_changes_requested';--> statement-breakpoint
ALTER TYPE "public"."request_event_type" ADD VALUE 'estimate_draft_saved';--> statement-breakpoint
ALTER TYPE "public"."request_event_type" ADD VALUE 'estimate_sent';--> statement-breakpoint
ALTER TYPE "public"."request_event_type" ADD VALUE 'estimate_approved';--> statement-breakpoint
ALTER TYPE "public"."request_event_type" ADD VALUE 'estimate_changes_requested';--> statement-breakpoint
ALTER TYPE "public"."request_event_type" ADD VALUE 'parts_ready';--> statement-breakpoint
ALTER TYPE "public"."request_event_type" ADD VALUE 'repair_started';--> statement-breakpoint
ALTER TYPE "public"."request_event_type" ADD VALUE 'request_closed';--> statement-breakpoint
ALTER TYPE "public"."request_status" ADD VALUE 'inspection_review';--> statement-breakpoint
ALTER TYPE "public"."request_status" ADD VALUE 'ready_for_estimate';--> statement-breakpoint
ALTER TYPE "public"."request_status" ADD VALUE 'awaiting_approval';--> statement-breakpoint
ALTER TYPE "public"."request_status" ADD VALUE 'estimate_changes_requested';--> statement-breakpoint
ALTER TYPE "public"."request_status" ADD VALUE 'awaiting_parts';--> statement-breakpoint
ALTER TYPE "public"."request_status" ADD VALUE 'ready_for_repair';--> statement-breakpoint
ALTER TYPE "public"."request_status" ADD VALUE 'repair_in_progress';--> statement-breakpoint
ALTER TYPE "public"."request_status" ADD VALUE 'completion_review';--> statement-breakpoint
ALTER TYPE "public"."request_status" ADD VALUE 'closed';--> statement-breakpoint
CREATE TABLE "service_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"assignment_id" uuid NOT NULL,
	"appointment_id" uuid,
	"estimate_id" uuid,
	"author_id" uuid NOT NULL,
	"kind" "service_report_kind" NOT NULL,
	"revision" integer NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"status" "service_report_status" DEFAULT 'draft' NOT NULL,
	"outcome" "service_report_outcome" DEFAULT 'completed' NOT NULL,
	"actual_date" date NOT NULL,
	"findings" text DEFAULT '' NOT NULL,
	"recommendations" text DEFAULT '' NOT NULL,
	"parts" text DEFAULT '' NOT NULL,
	"review_note" text,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"submitted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reports_parent_id_unique" UNIQUE("request_id","id"),
	CONSTRAINT "reports_revision_unique" UNIQUE("assignment_id","kind","revision"),
	CONSTRAINT "reports_shape" CHECK ("service_reports"."revision" > 0 and "service_reports"."version" > 0 and length("service_reports"."findings") <= 4000 and length("service_reports"."recommendations") <= 4000 and length("service_reports"."parts") <= 2000 and ("service_reports"."review_note" is null or length("service_reports"."review_note") <= 2000) and (("service_reports"."kind" = 'inspection' and "service_reports"."appointment_id" is not null and "service_reports"."estimate_id" is null) or ("service_reports"."kind" = 'completion' and "service_reports"."appointment_id" is null and "service_reports"."estimate_id" is not null)) and ("service_reports"."status" = 'draft' or ("service_reports"."submitted_at" is not null and length(btrim("service_reports"."findings")) > 0)) and ("service_reports"."status" not in ('accepted','changes_requested') or "service_reports"."reviewed_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "service_report_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"report_id" uuid NOT NULL,
	"request_item_id" uuid NOT NULL,
	CONSTRAINT "report_items_unique" UNIQUE("report_id","request_item_id")
);
--> statement-breakpoint
CREATE TABLE "service_report_attachments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"report_id" uuid NOT NULL,
	"media_asset_id" uuid NOT NULL,
	"filename" varchar(255) NOT NULL,
	"position" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "service_report_attachments_media_asset_id_unique" UNIQUE("media_asset_id"),
	CONSTRAINT "report_attachments_position_unique" UNIQUE("report_id","position"),
	CONSTRAINT "report_attachments_position_shape" CHECK ("service_report_attachments"."position" between 0 and 5)
);
--> statement-breakpoint
CREATE TABLE "service_estimates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"status" "service_estimate_status" DEFAULT 'draft' NOT NULL,
	"scope" text NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"currency" varchar(3) DEFAULT 'USD' NOT NULL,
	"total_cents" integer NOT NULL,
	"inspection_hash" varchar(64) NOT NULL,
	"created_by" uuid,
	"sent_at" timestamp with time zone,
	"decided_at" timestamp with time zone,
	"decision_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "estimates_request_revision_unique" UNIQUE("request_id","revision"),
	CONSTRAINT "estimates_parent_id_unique" UNIQUE("request_id","id"),
	CONSTRAINT "estimates_shape" CHECK ("service_estimates"."revision" > 0 and "service_estimates"."version" > 0 and "service_estimates"."total_cents" between 0 and 100000000 and "service_estimates"."currency" = 'USD' and length(btrim("service_estimates"."scope")) between 1 and 4000 and length("service_estimates"."notes") <= 2000 and "service_estimates"."inspection_hash" ~ '^[0-9a-f]{64}$' and ("service_estimates"."status" = 'draft' or "service_estimates"."sent_at" is not null) and ("service_estimates"."status" not in ('accepted','changes_requested') or "service_estimates"."decided_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "service_estimate_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"estimate_id" uuid NOT NULL,
	"description" varchar(300) NOT NULL,
	"quantity" integer NOT NULL,
	"unit_cents" integer NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "estimate_items_position_unique" UNIQUE("estimate_id","position"),
	CONSTRAINT "estimate_items_shape" CHECK (length(btrim("service_estimate_items"."description")) > 0 and "service_estimate_items"."quantity" between 1 and 1000 and "service_estimate_items"."unit_cents" between 0 and 100000000 and "service_estimate_items"."position" between 0 and 49)
);
--> statement-breakpoint
CREATE TABLE "service_estimate_parts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"estimate_id" uuid NOT NULL,
	"description" varchar(300) NOT NULL,
	"quantity" integer NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "estimate_parts_position_unique" UNIQUE("estimate_id","position"),
	CONSTRAINT "estimate_parts_shape" CHECK (length(btrim("service_estimate_parts"."description")) > 0 and "service_estimate_parts"."quantity" between 1 and 1000 and "service_estimate_parts"."position" between 0 and 49)
);
--> statement-breakpoint
CREATE TABLE "assignment_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"assignment_id" uuid NOT NULL,
	"sender_id" uuid,
	"sender_name" varchar(150) NOT NULL,
	"sender_role" "user_role" NOT NULL,
	"body" text NOT NULL,
	"operation_key" uuid NOT NULL,
	"payload_hash" varchar(64) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "messages_sender_operation_unique" UNIQUE("sender_id","operation_key"),
	CONSTRAINT "messages_shape" CHECK (length(btrim("assignment_messages"."body")) between 1 and 2000 and "assignment_messages"."sender_role" in ('staff','technician') and "assignment_messages"."payload_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "user_notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"assignment_id" uuid,
	"source_key" varchar(150) NOT NULL,
	"title" varchar(150) NOT NULL,
	"body" varchar(300) NOT NULL,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notifications_user_source_unique" UNIQUE("user_id","source_key"),
	CONSTRAINT "notifications_text_shape" CHECK (length(btrim("user_notifications"."title")) > 0 and length(btrim("user_notifications"."body")) > 0)
);
--> statement-breakpoint
ALTER TABLE "media_upload_intents" ADD COLUMN "purpose" varchar(20) DEFAULT 'intake' NOT NULL;--> statement-breakpoint
ALTER TABLE "media_upload_intents" ADD COLUMN "assignment_id" uuid;--> statement-breakpoint
ALTER TABLE "service_reports" ADD CONSTRAINT "service_reports_request_id_service_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."service_requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_reports" ADD CONSTRAINT "service_reports_appointment_id_service_appointments_id_fk" FOREIGN KEY ("appointment_id") REFERENCES "public"."service_appointments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_reports" ADD CONSTRAINT "service_reports_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_reports" ADD CONSTRAINT "service_reports_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_reports" ADD CONSTRAINT "reports_assignment_parent_fk" FOREIGN KEY ("request_id","assignment_id") REFERENCES "public"."service_assignments"("request_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_reports" ADD CONSTRAINT "reports_estimate_parent_fk" FOREIGN KEY ("request_id","estimate_id") REFERENCES "public"."service_estimates"("request_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_report_items" ADD CONSTRAINT "report_items_report_fk" FOREIGN KEY ("request_id","report_id") REFERENCES "public"."service_reports"("request_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_report_items" ADD CONSTRAINT "report_items_item_fk" FOREIGN KEY ("request_id","request_item_id") REFERENCES "public"."service_request_items"("request_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_report_attachments" ADD CONSTRAINT "service_report_attachments_report_id_service_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."service_reports"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_report_attachments" ADD CONSTRAINT "service_report_attachments_media_asset_id_media_assets_id_fk" FOREIGN KEY ("media_asset_id") REFERENCES "public"."media_assets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_estimates" ADD CONSTRAINT "service_estimates_request_id_service_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."service_requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_estimates" ADD CONSTRAINT "service_estimates_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_estimate_items" ADD CONSTRAINT "service_estimate_items_estimate_id_service_estimates_id_fk" FOREIGN KEY ("estimate_id") REFERENCES "public"."service_estimates"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_estimate_parts" ADD CONSTRAINT "service_estimate_parts_estimate_id_service_estimates_id_fk" FOREIGN KEY ("estimate_id") REFERENCES "public"."service_estimates"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment_messages" ADD CONSTRAINT "assignment_messages_sender_id_users_id_fk" FOREIGN KEY ("sender_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment_messages" ADD CONSTRAINT "messages_assignment_parent_fk" FOREIGN KEY ("request_id","assignment_id") REFERENCES "public"."service_assignments"("request_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_notifications" ADD CONSTRAINT "user_notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_notifications" ADD CONSTRAINT "user_notifications_request_id_service_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."service_requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_notifications" ADD CONSTRAINT "user_notifications_assignment_id_service_assignments_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "public"."service_assignments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "reports_one_draft_unique" ON "service_reports" USING btree ("assignment_id","kind") WHERE "service_reports"."status" = 'draft';--> statement-breakpoint
CREATE INDEX "reports_review_queue_idx" ON "service_reports" USING btree ("kind","status","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "reports_request_idx" ON "service_reports" USING btree ("request_id","kind");--> statement-breakpoint
CREATE INDEX "reports_author_idx" ON "service_reports" USING btree ("author_id");--> statement-breakpoint
CREATE INDEX "reports_appointment_idx" ON "service_reports" USING btree ("appointment_id");--> statement-breakpoint
CREATE INDEX "reports_estimate_idx" ON "service_reports" USING btree ("estimate_id");--> statement-breakpoint
CREATE INDEX "reports_reviewed_by_idx" ON "service_reports" USING btree ("reviewed_by");--> statement-breakpoint
CREATE INDEX "report_items_parent_item_idx" ON "service_report_items" USING btree ("request_id","request_item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "estimates_current_draft_unique" ON "service_estimates" USING btree ("request_id") WHERE "service_estimates"."status" = 'draft';--> statement-breakpoint
CREATE INDEX "estimates_status_created_idx" ON "service_estimates" USING btree ("status","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "estimates_created_by_idx" ON "service_estimates" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "messages_assignment_created_idx" ON "assignment_messages" USING btree ("assignment_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "messages_sender_idx" ON "assignment_messages" USING btree ("sender_id");--> statement-breakpoint
CREATE INDEX "notifications_user_created_idx" ON "user_notifications" USING btree ("user_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "notifications_unread_idx" ON "user_notifications" USING btree ("user_id","created_at" DESC NULLS LAST) WHERE "user_notifications"."read_at" is null;--> statement-breakpoint
CREATE INDEX "notifications_request_idx" ON "user_notifications" USING btree ("request_id");--> statement-breakpoint
CREATE INDEX "notifications_assignment_idx" ON "user_notifications" USING btree ("assignment_id");--> statement-breakpoint
ALTER TABLE "media_upload_intents" ADD CONSTRAINT "media_upload_intents_assignment_id_service_assignments_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "public"."service_assignments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "upload_intent_assignment_idx" ON "media_upload_intents" USING btree ("assignment_id");--> statement-breakpoint
ALTER TABLE "media_upload_intents" ADD CONSTRAINT "upload_intent_purpose_shape" CHECK (("media_upload_intents"."purpose" = 'intake' and "media_upload_intents"."assignment_id" is null) or ("media_upload_intents"."purpose" = 'report' and "media_upload_intents"."assignment_id" is not null));