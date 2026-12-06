ALTER TYPE "public"."request_event_type" ADD VALUE 'payment_received';--> statement-breakpoint
CREATE TABLE "service_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"estimate_id" uuid NOT NULL,
	"method" varchar(10) NOT NULL,
	"status" varchar(10) NOT NULL,
	"amount_cents" integer NOT NULL,
	"currency" varchar(3) DEFAULT 'USD' NOT NULL,
	"session_id" text,
	"confirmed_by" uuid,
	"received_by" text,
	"note" text DEFAULT '' NOT NULL,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payments_shape" CHECK ("service_payments"."method" in ('stripe','cash') and "service_payments"."status" in ('pending','expired','paid') and "service_payments"."amount_cents" between 0 and 100000000 and "service_payments"."currency" = 'USD' and ("service_payments"."status" = 'paid') = ("service_payments"."paid_at" is not null) and ("service_payments"."method" <> 'cash' or ("service_payments"."status" = 'paid' and "service_payments"."received_by" is not null and length(btrim("service_payments"."received_by")) between 1 and 150)) and ("service_payments"."method" <> 'stripe' or "service_payments"."status" <> 'paid' or "service_payments"."session_id" is not null) and length("service_payments"."note") <= 2000)
);
--> statement-breakpoint
ALTER TABLE "service_payments" ADD CONSTRAINT "service_payments_request_id_service_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."service_requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_payments" ADD CONSTRAINT "service_payments_confirmed_by_users_id_fk" FOREIGN KEY ("confirmed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_payments" ADD CONSTRAINT "service_payments_request_id_estimate_id_service_estimates_request_id_id_fk" FOREIGN KEY ("request_id","estimate_id") REFERENCES "public"."service_estimates"("request_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "payments_active_request_unique" ON "service_payments" USING btree ("request_id") WHERE "service_payments"."status" in ('pending','paid');--> statement-breakpoint
CREATE UNIQUE INDEX "payments_session_unique" ON "service_payments" USING btree ("session_id");