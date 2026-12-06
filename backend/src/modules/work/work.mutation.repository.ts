import { and, eq } from "drizzle-orm";
import type { Database } from "../../db/index.js";
import type { Principal } from "../auth/auth.types.js";
import {
  serviceRequests as requests,
  serviceRequestEvents as events,
} from "../../db/schema/index.js";
import type { WorkCommand } from "./work.validation.js";
import { lockWorkRequest, retryTransaction, workChanged, workRole } from "./work.policy.js";
import { saveReport, reviewReport } from "./work.reports.js";
import {
  saveEstimate,
  sendEstimate,
  decideEstimate,
  requireApprovedEstimate,
} from "./work.estimates.js";
import { acceptedCoverage, customerConfirmed, workSnapshot } from "./work.snapshot.js";
import {
  saveServicePlan,
  confirmParts,
  startServices,
  shareCompletion,
  respondToCompletion,
} from "./work.services.js";
import { createNotices } from "../notifications/notifications.repository.js";
import { AppError } from "../../middleware/errors.js";
import { paidForEstimate } from "../payments/payments.policy.js";
import { paymentEstimate } from "../payments/payments.policy.js";
import { queueWorkflowEmails } from "../../services/notifications/workflow-emails.js";

export function createWorkMutations(db: Database) {
  return {
    mutate(principal: Principal, requestId: string, input: WorkCommand, hash: string, now: Date) {
      return retryTransaction(() =>
        db.transaction(async (tx) => {
          const request = await lockWorkRequest(tx, principal, requestId, now);
          const [replay] = await tx
            .select()
            .from(events)
            .where(
              and(eq(events.requestId, requestId), eq(events.operationKey, input.operationKey)),
            );
          if (replay) {
            if (replay.payloadHash !== hash || replay.actorUserId !== principal.user.id)
              throw new AppError(
                409,
                "OPERATION_CONFLICT",
                "This action was already saved with different details. Refresh the request.",
              );
            return { requestId, replayed: true };
          }
          if (request.version !== input.expectedRequestVersion || request.status === "closed")
            throw workChanged();
          let status: typeof requests.$inferSelect.status = request.status,
            eventType: typeof events.$inferInsert.eventType = "report_draft_saved";
          let assignmentId: string | null = null,
            appointmentId: string | null = null,
            notifyStaff = false,
            notifyCustomer = false;
          const details: Record<string, unknown> = { actorName: principal.user.fullName },
            technicianIds: string[] = [];
          if (input.action === "service_update") {
            workRole(principal, ["staff"]);
            eventType = "customer_service_updated";
            details.publicMessage = input.message;
            notifyCustomer = true;
          } else if (input.action === "cash_report") {
            workRole(principal, ["customer"]);
            const estimate = paymentEstimate(await workSnapshot(tx, requestId, request));
            if (await paidForEstimate(tx, requestId, estimate.id)) {
              throw new AppError(
                409,
                "PAYMENT_ALREADY_CONFIRMED",
                "Payment has already been confirmed.",
              );
            }
            eventType = "cash_payment_reported";
            details.receivedBy = input.receivedBy;
            details.note = input.note;
            details.amountCents = estimate.totalCents;
            details.currency = estimate.currency;
            notifyStaff = true;
          } else if (input.action === "report_save") {
            const result = await saveReport(tx, principal, request, input, now);
            status = result.status;
            eventType = result.eventType;
            assignmentId = result.report.assignmentId;
            appointmentId = result.report.appointmentId;
            details.reportId = result.report.id;
            notifyStaff = input.submit;
          } else if (input.action === "report_review") {
            const result = await reviewReport(tx, principal, request, input, now);
            status = result.status;
            eventType = result.eventType;
            assignmentId = result.report.assignmentId;
            appointmentId = result.report.appointmentId;
            details.reportId = result.report.id;
            details.note = input.note;
            technicianIds.push(result.technicianId);
            notifyCustomer = result.report.kind === "completion" && input.decision === "accept";
          } else if (input.action === "service_plan") {
            const result = await saveServicePlan(tx, principal, request, input, now);
            status = result.status;
            eventType = "service_plan_updated";
            details.services = input.services;
          } else if (input.action === "estimate_save") {
            const estimate = await saveEstimate(tx, principal, request, input, now);
            details.estimateId = estimate.id;
            eventType = "estimate_draft_saved";
          } else if (input.action === "estimate_send") {
            const estimate = await sendEstimate(tx, principal, request, input, now);
            details.estimateId = estimate.id;
            status = "awaiting_approval";
            eventType = "estimate_sent";
            notifyCustomer = true;
          } else if (input.action === "estimate_decide") {
            const result = await decideEstimate(tx, principal, request, input, now);
            details.estimateId = result.estimate.id;
            status = result.status;
            eventType =
              input.decision === "accept" ? "estimate_approved" : "estimate_changes_requested";
            notifyStaff = true;
          } else if (input.action === "parts_ready") {
            const result = await confirmParts(tx, principal, request, input, now);
            status = result.status;
            details.estimateId = result.estimateId;
            details.partIds = input.partIds;
            eventType = "parts_ready";
            notifyStaff = true;
          } else if (input.action === "repair_start") {
            const result = await startServices(tx, principal, request, input, now);
            status = result.status;
            details.estimateId = result.estimateId;
            details.requestItemIds = result.itemIds;
            technicianIds.push(...result.technicianIds);
            eventType = "repair_started";
            notifyCustomer = true;
          } else if (input.action === "completion_share") {
            const result = await shareCompletion(tx, principal, request, input, now);
            status = result.status;
            assignmentId = result.assignmentId;
            eventType = "completion_shared";
            details.reportId = input.id;
            notifyCustomer = true;
          } else if (input.action === "completion_respond") {
            const result = await respondToCompletion(tx, principal, request, input, now);
            status = result.status;
            assignmentId = result.assignmentId;
            details.reportId = input.id;
            details.requestItemIds = input.requestItemIds;
            eventType =
              input.decision === "confirmed"
                ? "customer_completion_confirmed"
                : "customer_completion_issue_reported";
            notifyStaff = true;
            if (result.technicianId) technicianIds.push(result.technicianId);
          } else {
            workRole(principal, ["staff"]);
            const snapshot = await workSnapshot(tx, requestId, request);
            const estimate = requireApprovedEstimate(snapshot);
            if (!acceptedCoverage(snapshot, "completion"))
              throw new AppError(
                409,
                "COMPLETION_REVIEWS_REQUIRED",
                "Accept completion reports for every service before closing the request.",
              );
            if (!customerConfirmed(snapshot))
              throw new AppError(
                409,
                "CUSTOMER_CONFIRMATION_REQUIRED",
                "The customer must confirm every completed service before this request can be closed.",
              );
            const payment = await paidForEstimate(tx, requestId, estimate.id);
            if (
              !payment ||
              payment.amountCents !== estimate.totalCents ||
              payment.currency !== estimate.currency
            )
              throw new AppError(
                409,
                "PAYMENT_REQUIRED",
                "Confirm the full service payment before closing this request.",
              );
            status = "closed";
            eventType = "request_closed";
            details.note = input.note;
            notifyCustomer = true;
            technicianIds.push(...snapshot.assignments.map((row) => row.technicianId));
          }
          // A delayed payment can precede a revised completion response. Close once both gates pass.
          if (
            status === "ready_to_close" &&
            input.action !== "cash_report" &&
            input.action !== "service_update"
          ) {
            const payment = await paidForEstimate(tx, requestId);
            if (payment) {
              const snapshot = await workSnapshot(tx, requestId, { ...request, status });
              const estimate = requireApprovedEstimate(snapshot);
              if (
                payment.estimateId === estimate.id &&
                payment.amountCents === estimate.totalCents &&
                payment.currency === estimate.currency &&
                acceptedCoverage(snapshot, "completion") &&
                customerConfirmed(snapshot)
              ) {
                status = "closed";
                details.paymentId = payment.id;
                details.closedAfterPayment = true;
                notifyCustomer = true;
              }
            }
          }
          await tx
            .update(requests)
            .set({ status, version: request.version + 1, updatedAt: now })
            .where(eq(requests.id, requestId));
          const [event] = await tx
            .insert(events)
            .values({
              requestId,
              requestVersion: request.version + 1,
              eventType,
              fromStatus: request.status,
              toStatus: status,
              fromPriority: request.priority,
              toPriority: request.priority,
              actorUserId: principal.user.id,
              actorRole: principal.user.role,
              assignmentId,
              appointmentId,
              operationKey: input.operationKey,
              payloadHash: hash,
              details,
              createdAt: now,
            })
            .returning({ id: events.id });
          if (
            eventType === "customer_service_updated" ||
            eventType === "cash_payment_reported" ||
            eventType === "completion_submitted" ||
            eventType === "inspection_submitted" ||
            eventType === "customer_completion_confirmed" ||
            eventType === "repair_started" ||
            eventType === "parts_ready" ||
            eventType === "estimate_sent" ||
            eventType === "estimate_approved" ||
            eventType === "estimate_changes_requested" ||
            eventType === "completion_shared" ||
            (eventType === "report_accepted" && notifyCustomer) ||
            eventType === "customer_completion_issue_reported" ||
            status === "closed"
          ) {
            await queueWorkflowEmails(
              tx,
              {
                requestId,
                eventId: event.id,
                customerId: request.customerId,
                customerKind:
                  status === "closed"
                    ? "customer_request_closed"
                    : eventType === "estimate_sent"
                      ? "customer_estimate_ready"
                      : eventType === "repair_started" || eventType === "customer_service_updated"
                        ? "customer_service_update"
                        : eventType === "customer_completion_confirmed" &&
                            status === "ready_to_close"
                          ? "customer_payment_requested"
                          : notifyCustomer
                            ? "customer_completion_ready"
                            : undefined,
                staffKind:
                  eventType === "customer_completion_issue_reported"
                    ? "staff_completion_issue"
                    : eventType === "estimate_approved" ||
                        eventType === "estimate_changes_requested"
                      ? "staff_estimate_decision"
                      : eventType === "cash_payment_reported"
                        ? "staff_cash_reported"
                        : eventType === "completion_submitted" ||
                            eventType === "inspection_submitted"
                          ? "staff_report_submitted"
                          : eventType === "customer_completion_confirmed"
                            ? "staff_completion_confirmed"
                            : eventType === "parts_ready"
                              ? "staff_parts_ready"
                              : undefined,
                technicianKind:
                  eventType === "customer_completion_issue_reported"
                    ? "technician_completion_issue"
                    : undefined,
                technicianIds,
              },
              now,
            );
          }
          const titles: Partial<Record<typeof eventType, string>> = {
            customer_service_updated: "Service update shared with customer",
            cash_payment_reported: "Customer reported cash payment - verify receipt",
            inspection_submitted: "Inspection report received",
            completion_submitted: "Completion report received",
            report_accepted: notifyCustomer
              ? "Please confirm your completed service"
              : "Your report was accepted",
            report_changes_requested: "Report changes requested",
            estimate_sent: "Your estimate is ready",
            estimate_approved: "Estimate approved",
            estimate_changes_requested: "Estimate changes requested",
            parts_ready: "Parts are ready",
            repair_started: "Service work started",
            request_closed: "Service request closed",
            completion_shared: "Please confirm your completed service",
            customer_completion_confirmed: "Customer confirmed completed work",
            customer_completion_issue_reported: "Customer reported a completion issue",
          };
          if (notifyStaff || notifyCustomer || technicianIds.length)
            await createNotices(
              tx,
              {
                requestId,
                assignmentId: assignmentId ?? undefined,
                sourceKey: `event:${event.id}`,
                title: titles[eventType] ?? "Service request updated",
                body: `Request AV-${request.requestNumber.toString().padStart(6, "0")} has an update.`,
                staff: notifyStaff,
                userIds: [
                  ...new Set([...technicianIds, ...(notifyCustomer ? [request.customerId] : [])]),
                ],
              },
              now,
              principal.user.id,
            );
          return { requestId, replayed: false };
        }),
      );
    },
  };
}
