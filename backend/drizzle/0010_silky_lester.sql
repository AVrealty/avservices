ALTER TYPE "public"."request_notification_kind" ADD VALUE 'customer_estimate_ready';--> statement-breakpoint
ALTER TYPE "public"."request_notification_kind" ADD VALUE 'staff_estimate_decision';--> statement-breakpoint
ALTER TYPE "public"."request_notification_kind" ADD VALUE 'customer_completion_ready';--> statement-breakpoint
ALTER TYPE "public"."request_notification_kind" ADD VALUE 'customer_payment_confirmed';--> statement-breakpoint
ALTER TYPE "public"."request_notification_kind" ADD VALUE 'customer_request_closed';--> statement-breakpoint
ALTER TYPE "public"."request_notification_kind" ADD VALUE 'staff_completion_issue';--> statement-breakpoint
ALTER TYPE "public"."request_notification_kind" ADD VALUE 'technician_completion_issue';--> statement-breakpoint
ALTER TYPE "public"."request_notification_kind" ADD VALUE 'customer_visit_reminder';--> statement-breakpoint
ALTER TYPE "public"."request_notification_kind" ADD VALUE 'technician_visit_reminder';