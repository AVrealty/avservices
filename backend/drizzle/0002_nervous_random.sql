CREATE TYPE "public"."request_notification_kind" AS ENUM('customer_receipt', 'staff_new_request');--> statement-breakpoint
CREATE TYPE "public"."notification_status" AS ENUM('pending', 'processing', 'sent', 'failed');--> statement-breakpoint
CREATE TYPE "public"."request_event_type" AS ENUM('submitted', 'review_started');--> statement-breakpoint
CREATE TYPE "public"."request_priority" AS ENUM('low', 'normal', 'high');--> statement-breakpoint
CREATE TYPE "public"."request_resource_type" AS ENUM('image', 'video');--> statement-breakpoint
CREATE TYPE "public"."request_status" AS ENUM('submitted', 'under_review');--> statement-breakpoint
CREATE TYPE "public"."request_timing" AS ENUM('soon', 'this_week', 'planning');--> statement-breakpoint
CREATE TYPE "public"."upload_intent_state" AS ENUM('issued', 'ready', 'attached', 'pending_cleanup', 'cleaned');--> statement-breakpoint
CREATE TABLE "service_categories" (
	"id" varchar(50) PRIMARY KEY NOT NULL,
	"name" varchar(100) NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"display_order" smallint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "service_category_shape" CHECK ("service_categories"."id" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(btrim("service_categories"."name")) > 0)
);
--> statement-breakpoint
CREATE TABLE "service_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_number" bigint GENERATED ALWAYS AS IDENTITY (sequence name "service_requests_request_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"customer_id" uuid NOT NULL,
	"notes" text,
	"street_address" varchar(250) NOT NULL,
	"city" varchar(100) NOT NULL,
	"state_code" char(2) DEFAULT 'TX' NOT NULL,
	"country_code" char(2) DEFAULT 'US' NOT NULL,
	"postal_code" varchar(10) NOT NULL,
	"latitude" double precision NOT NULL,
	"longitude" double precision NOT NULL,
	"location_accuracy_meters" double precision,
	"preferred_timing" "request_timing",
	"priority" "request_priority" DEFAULT 'normal' NOT NULL,
	"status" "request_status" DEFAULT 'submitted' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"submission_key" uuid NOT NULL,
	"payload_hash" varchar(64) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "service_requests_request_number_unique" UNIQUE("request_number"),
	CONSTRAINT "requests_customer_submission_unique" UNIQUE("customer_id","submission_key"),
	CONSTRAINT "requests_text_shape" CHECK (length(btrim("service_requests"."street_address")) > 0 and length(btrim("service_requests"."city")) > 0 and ("service_requests"."notes" is null or length("service_requests"."notes") <= 2000)),
	CONSTRAINT "requests_location_shape" CHECK ("service_requests"."latitude" between -90 and 90 and "service_requests"."longitude" between -180 and 180 and ("service_requests"."location_accuracy_meters" is null or ("service_requests"."location_accuracy_meters" >= 0 and "service_requests"."location_accuracy_meters" < 'Infinity'::float8))),
	CONSTRAINT "requests_zip_shape" CHECK ("service_requests"."postal_code" ~ '^[0-9]{5}(-[0-9]{4})?$'),
	CONSTRAINT "requests_version_hash" CHECK ("service_requests"."version" > 0 and "service_requests"."payload_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "service_request_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"client_item_key" uuid NOT NULL,
	"category_id" varchar(50) NOT NULL,
	"description" text NOT NULL,
	"position" smallint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "request_items_key_unique" UNIQUE("request_id","client_item_key"),
	CONSTRAINT "request_items_position_unique" UNIQUE("request_id","position"),
	CONSTRAINT "request_items_parent_id_unique" UNIQUE("request_id","id"),
	CONSTRAINT "request_items_shape" CHECK ("service_request_items"."position" >= 0 and length(btrim("service_request_items"."description")) > 0 and length("service_request_items"."description") <= 2000)
);
--> statement-breakpoint
CREATE TABLE "service_request_attachments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"request_item_id" uuid,
	"media_asset_id" uuid NOT NULL,
	"original_filename" varchar(255) NOT NULL,
	"position" smallint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "service_request_attachments_media_asset_id_unique" UNIQUE("media_asset_id"),
	CONSTRAINT "request_attachments_position_unique" UNIQUE("request_id","position"),
	CONSTRAINT "request_attachments_shape" CHECK ("service_request_attachments"."position" between 0 and 5 and length(btrim("service_request_attachments"."original_filename")) > 0)
);
--> statement-breakpoint
CREATE TABLE "service_request_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"request_version" integer NOT NULL,
	"event_type" "request_event_type" NOT NULL,
	"from_status" "request_status",
	"to_status" "request_status" NOT NULL,
	"from_priority" "request_priority",
	"to_priority" "request_priority" NOT NULL,
	"actor_user_id" uuid,
	"actor_role" "user_role" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "request_events_version_unique" UNIQUE("request_id","request_version"),
	CONSTRAINT "request_events_version_shape" CHECK ("service_request_events"."request_version" > 0)
);
--> statement-breakpoint
CREATE TABLE "media_upload_intents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"uploaded_by" uuid,
	"draft_key" uuid NOT NULL,
	"client_file_key" uuid NOT NULL,
	"public_id" text NOT NULL,
	"resource_type" "request_resource_type" NOT NULL,
	"original_filename" varchar(255) NOT NULL,
	"declared_mime_type" varchar(100) NOT NULL,
	"declared_size_bytes" bigint NOT NULL,
	"state" "upload_intent_state" DEFAULT 'issued' NOT NULL,
	"media_asset_id" uuid,
	"expires_at" timestamp with time zone NOT NULL,
	"next_cleanup_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "media_upload_intents_public_id_unique" UNIQUE("public_id"),
	CONSTRAINT "media_upload_intents_media_asset_id_unique" UNIQUE("media_asset_id"),
	CONSTRAINT "upload_intent_file_unique" UNIQUE("uploaded_by","draft_key","client_file_key"),
	CONSTRAINT "upload_intent_shape" CHECK ("media_upload_intents"."declared_size_bytes" > 0 and "media_upload_intents"."expires_at" > "media_upload_intents"."created_at" and ("media_upload_intents"."state" not in ('ready','attached') or "media_upload_intents"."media_asset_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "notification_outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"kind" "request_notification_kind" NOT NULL,
	"recipient_email" varchar(254) NOT NULL,
	"status" "notification_status" DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"locked_until" timestamp with time zone,
	"lock_token" uuid,
	"sent_at" timestamp with time zone,
	"last_error_code" varchar(100),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_request_recipient_unique" UNIQUE("request_id","kind","recipient_email"),
	CONSTRAINT "notification_shape" CHECK ("notification_outbox"."attempts" >= 0 and ("notification_outbox"."status" <> 'sent' or "notification_outbox"."sent_at" is not null) and ("notification_outbox"."status" <> 'processing' or ("notification_outbox"."lock_token" is not null and "notification_outbox"."locked_until" is not null)))
);
--> statement-breakpoint
ALTER TABLE "media_assets" DROP CONSTRAINT "media_assets_uploaded_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "media_assets" ALTER COLUMN "uploaded_by" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "service_requests" ADD CONSTRAINT "service_requests_customer_id_users_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_request_items" ADD CONSTRAINT "service_request_items_request_id_service_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."service_requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_request_items" ADD CONSTRAINT "service_request_items_category_id_service_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."service_categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_request_attachments" ADD CONSTRAINT "service_request_attachments_request_id_service_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."service_requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_request_attachments" ADD CONSTRAINT "service_request_attachments_media_asset_id_media_assets_id_fk" FOREIGN KEY ("media_asset_id") REFERENCES "public"."media_assets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_request_attachments" ADD CONSTRAINT "request_attachment_item_fk" FOREIGN KEY ("request_id","request_item_id") REFERENCES "public"."service_request_items"("request_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_request_events" ADD CONSTRAINT "service_request_events_request_id_service_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."service_requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_request_events" ADD CONSTRAINT "service_request_events_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_upload_intents" ADD CONSTRAINT "media_upload_intents_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_upload_intents" ADD CONSTRAINT "media_upload_intents_media_asset_id_media_assets_id_fk" FOREIGN KEY ("media_asset_id") REFERENCES "public"."media_assets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_outbox" ADD CONSTRAINT "notification_outbox_request_id_service_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."service_requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "requests_customer_created_idx" ON "service_requests" USING btree ("customer_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "requests_status_created_idx" ON "service_requests" USING btree ("status","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "requests_created_idx" ON "service_requests" USING btree ("created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "requests_priority_created_idx" ON "service_requests" USING btree ("priority","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "request_items_category_idx" ON "service_request_items" USING btree ("category_id","request_id");--> statement-breakpoint
CREATE INDEX "request_attachments_item_idx" ON "service_request_attachments" USING btree ("request_id","request_item_id");--> statement-breakpoint
CREATE INDEX "request_events_actor_idx" ON "service_request_events" USING btree ("actor_user_id");--> statement-breakpoint
CREATE INDEX "upload_intent_cleanup_idx" ON "media_upload_intents" USING btree ("state","next_cleanup_at","id");--> statement-breakpoint
CREATE INDEX "notification_due_idx" ON "notification_outbox" USING btree ("status","next_attempt_at","id");--> statement-breakpoint
CREATE INDEX "notification_lease_idx" ON "notification_outbox" USING btree ("locked_until") WHERE "notification_outbox"."status" = 'processing';--> statement-breakpoint
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;