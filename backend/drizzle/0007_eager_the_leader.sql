ALTER TYPE "public"."request_event_type" ADD VALUE 'service_plan_updated';--> statement-breakpoint
ALTER TYPE "public"."request_event_type" ADD VALUE 'completion_shared';--> statement-breakpoint
ALTER TYPE "public"."request_event_type" ADD VALUE 'customer_completion_confirmed';--> statement-breakpoint
ALTER TYPE "public"."request_event_type" ADD VALUE 'customer_completion_issue_reported';--> statement-breakpoint
ALTER TYPE "public"."request_status" ADD VALUE 'awaiting_customer_confirmation';--> statement-breakpoint
ALTER TYPE "public"."request_status" ADD VALUE 'completion_issue_reported';--> statement-breakpoint
ALTER TYPE "public"."request_status" ADD VALUE 'ready_to_close';--> statement-breakpoint
CREATE TABLE "service_completion_responses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"request_item_id" uuid NOT NULL,
	"report_id" uuid NOT NULL,
	"customer_id" uuid,
	"decision" varchar(30) NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "completion_responses_report_item_unique" UNIQUE("report_id","request_item_id"),
	CONSTRAINT "completion_responses_shape" CHECK ("service_completion_responses"."decision" in ('confirmed','issue_reported') and length("service_completion_responses"."note") <= 2000 and ("service_completion_responses"."decision" <> 'issue_reported' or length(btrim("service_completion_responses"."note")) > 0))
);
--> statement-breakpoint
ALTER TABLE "service_request_items" ADD COLUMN "inspection_required" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "service_request_items" ADD COLUMN "work_started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "service_request_items" ADD COLUMN "work_estimate_id" uuid;--> statement-breakpoint
ALTER TABLE "service_reports" ADD COLUMN "customer_summary" text;--> statement-breakpoint
ALTER TABLE "service_report_attachments" ADD COLUMN "customer_visible" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "service_estimate_parts" ADD COLUMN "request_item_id" uuid;--> statement-breakpoint
ALTER TABLE "service_estimate_parts" ADD COLUMN "ready_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "service_estimate_parts" ADD COLUMN "ready_by" uuid;--> statement-breakpoint
ALTER TABLE "service_completion_responses" ADD CONSTRAINT "service_completion_responses_customer_id_users_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_completion_responses" ADD CONSTRAINT "completion_responses_report_parent_fk" FOREIGN KEY ("request_id","report_id") REFERENCES "public"."service_reports"("request_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_completion_responses" ADD CONSTRAINT "completion_responses_item_parent_fk" FOREIGN KEY ("request_id","request_item_id") REFERENCES "public"."service_request_items"("request_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "completion_responses_item_idx" ON "service_completion_responses" USING btree ("request_id","request_item_id");--> statement-breakpoint
CREATE INDEX "completion_responses_customer_idx" ON "service_completion_responses" USING btree ("customer_id");--> statement-breakpoint
ALTER TABLE "service_request_items" ADD CONSTRAINT "request_items_work_estimate_fk" FOREIGN KEY ("request_id","work_estimate_id") REFERENCES "public"."service_estimates"("request_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_estimate_parts" ADD CONSTRAINT "service_estimate_parts_request_item_id_service_request_items_id_fk" FOREIGN KEY ("request_item_id") REFERENCES "public"."service_request_items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_estimate_parts" ADD CONSTRAINT "service_estimate_parts_ready_by_users_id_fk" FOREIGN KEY ("ready_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "request_items_work_estimate_idx" ON "service_request_items" USING btree ("work_estimate_id");--> statement-breakpoint
CREATE INDEX "estimate_parts_request_item_idx" ON "service_estimate_parts" USING btree ("request_item_id");--> statement-breakpoint
CREATE INDEX "estimate_parts_ready_by_idx" ON "service_estimate_parts" USING btree ("ready_by");--> statement-breakpoint
ALTER TABLE "service_request_items" ADD CONSTRAINT "request_items_work_shape" CHECK (("service_request_items"."work_started_at" is null) = ("service_request_items"."work_estimate_id" is null));--> statement-breakpoint
ALTER TABLE "service_reports" ADD CONSTRAINT "reports_customer_summary_shape" CHECK ("service_reports"."customer_summary" is null or ("service_reports"."kind" = 'completion' and length(btrim("service_reports"."customer_summary")) between 1 and 2000));