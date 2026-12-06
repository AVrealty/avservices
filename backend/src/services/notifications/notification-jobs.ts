import type { notificationOutbox } from "../../db/schema/notificationOutbox.js";

type Job = typeof notificationOutbox.$inferInsert;
export const smsKinds = new Set<Job["kind"]>([
  "staff_new_request",
  "technician_assignment",
  "customer_assignment",
  "technician_assignment_ended",
  "technician_appointment",
  "customer_appointment",
  "customer_visit_reminder",
  "technician_visit_reminder",
  "customer_payment_confirmed",
  "customer_request_closed",
]);

// Each channel has its own durable lease, retries and acknowledgement.
export function notificationJobs(jobs: Job[]): Job[] {
  return jobs.flatMap((job) => [
    { ...job, channel: "email" },
    ...(smsKinds.has(job.kind) ? [{ ...job, channel: "sms" }] : []),
  ]);
}
