import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../../db/index.js";
import {
  notificationOutbox,
  serviceRequests,
  serviceRequestEvents,
  users,
  serviceEstimates,
  serviceReports,
  serviceAppointments,
  servicePayments,
} from "../../db/schema/index.js";
import type { RequestMail } from "./outbox.types.js";
import { PaymentsService } from "../../modules/payments/payments.service.js";
import { paymentInvoicePdf } from "../../modules/payments/payments.invoice-pdf.js";
import { operationalContent } from "./operational-content.js";

const workflowKinds = new Set([
  "customer_estimate_ready",
  "staff_estimate_decision",
  "customer_completion_ready",
  "customer_payment_confirmed",
  "customer_request_closed",
  "staff_completion_issue",
  "technician_completion_issue",
  "customer_visit_reminder",
  "technician_visit_reminder",
  "customer_service_update",
  "customer_payment_requested",
  "staff_report_submitted",
  "staff_completion_confirmed",
  "staff_payment_confirmed",
  "staff_parts_ready",
  "staff_cash_reported",
]);

export async function requestEmailContent(
  db: Database,
  job: typeof notificationOutbox.$inferSelect,
  now: Date,
): Promise<Partial<RequestMail> | null> {
  if (!workflowKinds.has(job.kind)) {
    if (job.kind === "customer_receipt") return {};
    return operationalContent(db, job);
  }
  if (!job.eventId) return null;
  const [event] = await db
    .select()
    .from(serviceRequestEvents)
    .where(
      and(
        eq(serviceRequestEvents.id, job.eventId),
        eq(serviceRequestEvents.requestId, job.requestId),
      ),
    );
  const [request] = await db
    .select()
    .from(serviceRequests)
    .where(eq(serviceRequests.id, job.requestId));
  const [recipient] = await db
    .select()
    .from(users)
    .where(and(eq(users.email, job.recipientEmail), eq(users.accountStatus, "active")));
  if (!event || !request || !recipient) return null;
  if (
    job.kind.startsWith("customer_") &&
    (recipient.id !== request.customerId || recipient.role !== "customer")
  )
    return null;
  if (job.kind.startsWith("staff_") && recipient.role !== "staff") return null;
  // Technician assignment eligibility is checked by notificationCurrent before this function.
  const money = (amount: number, currency: string) =>
    new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount / 100);
  const detailId = (key: string) => z.uuid().safeParse(event.details?.[key]);
  if (job.kind === "customer_service_update" && event.eventType === "customer_service_updated") {
    return {
      title: "An update on your service request",
      description: String(
        event.details?.publicMessage ?? "Open your request for the latest update.",
      ),
    };
  }
  if (job.kind === "staff_cash_reported") {
    return {
      title: "Cash payment reported - verification required",
      description:
        "The customer reported handing over cash. Verify receipt before confirming payment. This report does not mark the request as paid.",
      facts: [
        { label: "Reported recipient", value: String(event.details?.receivedBy ?? "") },
        { label: "Customer note", value: String(event.details?.note ?? "") },
        {
          label: "Reported amount",
          value: money(
            Number(event.details?.amountCents ?? 0),
            String(event.details?.currency ?? "USD"),
          ),
        },
      ],
    };
  }
  const updates: Partial<Record<typeof job.kind, { title: string; description: string }>> = {
    customer_service_update: {
      title: "Service work has started",
      description:
        "Work on your approved services has started. Open your request for the latest progress.",
    },
    customer_payment_requested: {
      title: "Your service payment is due",
      description:
        "Thank you for confirming completion. Open your request to pay the approved amount online or review cash payment instructions.",
    },
    staff_report_submitted: {
      title: "Service report ready for review",
      description:
        "A technician submitted a service report. Review the report and take the next action.",
    },
    staff_completion_confirmed: {
      title: "Customer confirmed completion",
      description:
        "The customer confirmed completed work. Review remaining service and payment steps.",
    },
    staff_payment_confirmed: {
      title: "Service payment confirmed",
      description:
        "Payment has been verified. Open the request to review the payment and closure status.",
    },
    staff_parts_ready: {
      title: "Customer confirmed parts readiness",
      description:
        "The customer confirmed parts are ready. Review the request and arrange the next service steps.",
    },
  };
  const update = updates[job.kind];
  if (update) {
    if (job.kind === "customer_payment_requested" && request.status !== "ready_to_close")
      return null;
    if (job.kind === "staff_payment_confirmed") {
      const id = detailId("paymentId");
      if (!id.success) return null;
      const [paid] = await db
        .select()
        .from(servicePayments)
        .where(
          and(
            eq(servicePayments.id, id.data),
            eq(servicePayments.requestId, request.id),
            eq(servicePayments.status, "paid"),
          ),
        );
      if (!paid) return null;
      return {
        ...update,
        facts: [{ label: "Total paid", value: money(paid.amountCents, paid.currency) }],
      };
    }
    if (job.kind === "customer_payment_requested") {
      const [estimate] = await db
        .select()
        .from(serviceEstimates)
        .where(
          and(eq(serviceEstimates.requestId, request.id), eq(serviceEstimates.status, "accepted")),
        )
        .orderBy(desc(serviceEstimates.revision))
        .limit(1);
      if (!estimate) return null;
      return {
        ...update,
        facts: [{ label: "Amount due", value: money(estimate.totalCents, estimate.currency) }],
        actionLabel: "View payment options",
      };
    }
    return update;
  }

  if (job.kind === "customer_estimate_ready" || job.kind === "staff_estimate_decision") {
    const id = detailId("estimateId");
    if (!id.success) return null;
    const [estimate] = await db
      .select()
      .from(serviceEstimates)
      .where(and(eq(serviceEstimates.id, id.data), eq(serviceEstimates.requestId, request.id)));
    if (!estimate) return null;
    const customer = job.kind === "customer_estimate_ready";
    if (customer && estimate.status !== "sent") return null;
    return {
      title: customer
        ? "Your estimate is ready"
        : event.eventType === "estimate_approved"
          ? "Customer approved the estimate"
          : "Customer requested estimate changes",
      description: customer
        ? "Review the proposed service charges and approve the estimate or request changes."
        : event.eventType === "estimate_approved"
          ? "The customer approved this estimate. Review the request and arrange the next service steps."
          : "The customer requested changes. Open the estimate to review their feedback before sending a revision.",
      facts: [
        { label: "Estimate total", value: money(estimate.totalCents, estimate.currency) },
        { label: "Revision", value: String(estimate.revision) },
      ],
      actionLabel: customer ? "Review estimate" : "Review customer response",
      path: customer ? `/customer/estimates/${estimate.id}` : `/staff/requests/${request.id}`,
    };
  }
  if (job.kind === "customer_completion_ready") {
    const id = detailId("reportId");
    if (!id.success || request.status === "closed" || request.status === "ready_to_close")
      return null;
    const [report] = await db
      .select()
      .from(serviceReports)
      .where(and(eq(serviceReports.id, id.data), eq(serviceReports.requestId, request.id)));
    if (!report || report.kind !== "completion" || report.status !== "accepted") return null;
    const [latest] = await db
      .select({ id: serviceReports.id })
      .from(serviceReports)
      .where(
        and(
          eq(serviceReports.assignmentId, report.assignmentId),
          eq(serviceReports.kind, "completion"),
        ),
      )
      .orderBy(desc(serviceReports.revision))
      .limit(1);
    if (latest?.id !== report.id) return null;
    return {
      title: "Your completed service is ready to review",
      description:
        "Our team has reviewed the completed work. Please review your service details and confirm completion, or let us know if something needs attention.",
      actionLabel: "Review completed service",
    };
  }
  if (job.kind === "customer_payment_confirmed" || job.kind === "customer_request_closed") {
    const id = detailId("paymentId");
    const [payment] = await db
      .select()
      .from(servicePayments)
      .where(
        and(
          eq(servicePayments.requestId, request.id),
          eq(servicePayments.status, "paid"),
          id.success ? eq(servicePayments.id, id.data) : undefined,
        ),
      )
      .orderBy(desc(servicePayments.paidAt))
      .limit(1);
    if (!payment) return null;
    const invoice = await new PaymentsService(db, null).invoiceForCustomer(
      request.customerId,
      payment.id,
    );
    const closed = request.status === "closed";
    return {
      title: closed ? "Payment confirmed - request closed" : "Your payment is confirmed",
      description: closed
        ? "Thank you for choosing AV Services. Your payment is confirmed and your service request is closed. Your PDF invoice is attached."
        : "We received your payment. Your PDF invoice is attached. You can check any remaining service steps in your request.",
      facts: [
        { label: "Total paid", value: money(payment.amountCents, payment.currency) },
        {
          label: "Payment method",
          value: payment.method === "cash" ? "Cash - confirmed by staff" : "Online payment",
        },
        { label: "Request status", value: closed ? "Closed" : "Payment received" },
      ],
      actionLabel: "View invoice",
      path: `/api/v1/payments/${payment.id}/invoice`,
      attachments:
        job.channel === "sms"
          ? undefined
          : [
              {
                filename: `invoice-${invoice.reference}.pdf`,
                content: await paymentInvoicePdf(invoice),
                contentType: "application/pdf",
              },
            ],
    };
  }
  if (job.kind.endsWith("completion_issue")) {
    return {
      title: "Customer reported a service issue",
      description:
        "The customer reported an issue with completed work. Review their feedback and coordinate the follow-up before closing the request.",
      actionLabel: "Review service issue",
    };
  }
  if (job.kind.endsWith("visit_reminder")) {
    if (!event.appointmentId || request.status === "closed") return null;
    const [visit] = await db
      .select()
      .from(serviceAppointments)
      .where(eq(serviceAppointments.id, event.appointmentId));
    if (!visit || visit.status !== "scheduled") return null;
    const timezone = visit.timezone ?? "America/Chicago";
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
    if (
      visit.startsAt ? visit.startsAt <= now : !visit.inspectionDate || visit.inspectionDate < today
    )
      return null;
    const when = visit.startsAt
      ? new Intl.DateTimeFormat("en-US", {
          dateStyle: "full",
          timeStyle: "short",
          timeZone: timezone,
        }).format(visit.startsAt) + ` (${timezone})`
      : new Intl.DateTimeFormat("en-US", { dateStyle: "full", timeZone: "UTC" }).format(
          new Date(`${visit.inspectionDate}T12:00:00Z`),
        );
    const operational = await operationalContent(db, job);
    if (!operational) return null;
    return {
      title: "Your service visit is coming up",
      description:
        "A service visit is scheduled soon. Open the request to review the latest details and contact information.",
      facts: [
        { label: "Visit date", value: when },
        ...(operational.facts ?? []).filter((fact) => fact.label !== "Visit"),
      ],
      actionLabel: "View upcoming visit",
    };
  }
  return null;
}
