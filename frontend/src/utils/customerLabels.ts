import { requestStatusLabel, requestEventLabel } from "./requestLabels";
import type { CustomerOverview, CustomerEvent } from "@/types/customer";

const stages: Record<string, [string, string]> = {
  submitted: ["We received your request", "Our team will review the services you need."],
  under_review: [
    "Our team is reviewing your request",
    "We are checking the details and arranging the next step.",
  ],
  assigned: ["Your technician has been assigned", "See who will help with each service below."],
  inspection_scheduled: [
    "Your service visit is scheduled",
    "Your technician and visit details are shown below.",
  ],
  inspection_review: [
    "Our team is reviewing the inspection",
    "We will share your estimate when it is ready.",
  ],
  ready_for_estimate: [
    "Your estimate is being prepared",
    "Our team has the information needed to price your services.",
  ],
  awaiting_approval: [
    "Your estimate is ready to review",
    "Review the work and total before approving or asking for changes.",
  ],
  estimate_changes_requested: [
    "We received your requested changes",
    "Our team will review your feedback and update the estimate.",
  ],
  awaiting_parts: [
    "Let us know when your parts are ready",
    "Confirm only the parts available at your service address. Other services may continue separately.",
  ],
  ready_for_repair: [
    "Your services are ready for the next visit",
    "The required parts are confirmed. Our team will coordinate the work with your technician.",
  ],
  repair_in_progress: ["Work is in progress", "Follow the progress of each service below."],
  completion_review: [
    "Our team is reviewing the completed work",
    "We will share a completion summary for you to check.",
  ],
  awaiting_customer_confirmation: [
    "Please check your completed services",
    "Confirm the work you are happy with, or tell us what still needs attention.",
  ],
  completion_issue_reported: [
    "Our team is following up on your concern",
    "We received your report. Any updated completion summary will appear here for you to review.",
  ],
  ready_to_close: [
    "You have confirmed the completed work",
    "Complete your payment online, or ask our team to confirm cash received by your technician. Your request closes after payment is confirmed.",
  ],
  closed: [
    "Your service request is complete",
    "You can open your completed work, estimate and history below.",
  ],
};
export const customerStage = (status: string) =>
  stages[status] ?? [requestStatusLabel(status), "Follow updates to your services here."];
export const customerStatusLabel = (status: string) =>
  (
    ({
      submitted: "Request received",
      under_review: "Request under review",
      assigned: "Technician assigned",
      inspection_scheduled: "Visit scheduled",
      inspection_review: "Inspection under review",
      ready_for_estimate: "Estimate being prepared",
      awaiting_approval: "Estimate approval needed",
      estimate_changes_requested: "Estimate changes requested",
      awaiting_parts: "Waiting for your parts",
      ready_for_repair: "Ready for service",
      repair_in_progress: "Work in progress",
      completion_review: "Completed work under review",
      awaiting_customer_confirmation: "Your confirmation needed",
      completion_issue_reported: "Following up on your concern",
      ready_to_close: "Payment needed",
      closed: "Complete",
    }) as Record<string, string>
  )[status] ?? requestStatusLabel(status);
export function customerServiceStatus(
  service: CustomerOverview["services"][number],
  status?: string,
) {
  if (service.customerDecision === "confirmed") return "You confirmed completion";
  if (service.customerDecision === "issue_reported") return "Our team is following up";
  if (service.completionStatus === "accepted") return "Ready for your confirmation";
  if (service.completionStatus === "submitted") return "Completed work under review";
  if (service.workStarted) return "Work in progress";
  if (!service.partsReady) return "Waiting for parts";
  if (service.inspectionRequired && !service.inspectionComplete)
    return status === "inspection_scheduled"
      ? "Inspection visit scheduled"
      : status === "inspection_review"
        ? "Inspection under review"
        : service.assigned
          ? "Technician assigned"
          : "Technician being arranged";
  return service.assigned ? "Technician assigned" : "Next step being arranged";
}
export const customerActionLabel = (status: string) =>
  status === "awaiting_approval"
    ? "Review estimate"
    : status === "awaiting_parts"
      ? "Confirm available parts"
      : status === "awaiting_customer_confirmation"
        ? "Check completed work"
        : "View progress";
export function customerEventLabel(event: CustomerEvent) {
  if (event.type === "report_accepted")
    return event.reportKind === "inspection"
      ? "Inspection reviewed and accepted"
      : event.reportKind === "completion"
        ? "Completed work reviewed and accepted"
        : "Work update reviewed and accepted";
  if (event.type === "report_changes_requested")
    return event.reportKind === "inspection"
      ? "Inspection follow-up requested"
      : "Work follow-up requested";
  const labels: Record<string, string> = {
    review_started: "Our team started reviewing your request",
    inspection_submitted: "Technician submitted the inspection",
    completion_submitted: "Technician submitted completed work",
    estimate_sent: "Estimate shared for your review",
    estimate_approved: "Estimate approved",
    parts_ready: "Parts confirmed as available",
    completion_shared: "Completed work shared for your confirmation",
    customer_completion_confirmed: "Completed services confirmed",
    customer_completion_issue_reported: "An issue with completed work was reported",
    request_closed: "Service request completed",
  };
  return labels[event.type] ?? requestEventLabel(event.type);
}
