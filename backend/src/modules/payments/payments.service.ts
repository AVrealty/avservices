import { and, eq, inArray, desc, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../../db/index.js";
import {
  servicePayments as payments,
  serviceRequests as requests,
  serviceRequestEvents as events,
  serviceRequestItems,
  serviceCategories,
  serviceEstimateItems,
  serviceEstimates,
} from "../../db/schema/index.js";
import type { Principal } from "../auth/auth.types.js";
import type { RequestTransaction } from "../requests/requests.policy.js";
import type { RequestRow } from "../requests/requests.types.js";
import { lockWorkRequest, workChanged, workRole, retryTransaction } from "../work/work.policy.js";
import { workSnapshot } from "../work/work.snapshot.js";
import { requestScope } from "../assignments/assignments.scope.js";
import { paymentEstimate } from "./payments.policy.js";
import type { PaymentProvider, PaymentSession } from "../../services/payments/stripe.provider.js";
import { createNotices } from "../notifications/notifications.repository.js";
import { AppError } from "../../middleware/errors.js";
import { queueWorkflowEmails } from "../../services/notifications/workflow-emails.js";

type Payment = typeof payments.$inferSelect;
const versionInput = z.object({ expectedRequestVersion: z.number().int().positive() }).strict();
const cashInput = versionInput
  .extend({
    operationKey: z.uuid(),
    amountCents: z.number().int().min(0).max(100000000),
    receivedBy: z.string().trim().min(1).max(150),
    note: z.string().trim().max(2000),
  })
  .strict();

export class PaymentsService {
  constructor(
    private db: Database,
    private provider: PaymentProvider | null,
    private now = () => new Date(),
  ) {}

  private historyFields() {
    return {
      id: payments.id,
      requestId: requests.id,
      requestNumber: requests.requestNumber,
      method: payments.method,
      amountCents: payments.amountCents,
      currency: payments.currency,
      paidAt: payments.paidAt,
      serviceName: sql<string>`coalesce((select string_agg(${serviceCategories.name}, ' & ' order by ${serviceRequestItems.position}) from ${serviceRequestItems} join ${serviceCategories} on ${serviceCategories.id} = ${serviceRequestItems.categoryId} where ${serviceRequestItems.requestId} = ${requests.id}), 'Home services')`,
    };
  }

  async history(principal: Principal, page: number) {
    workRole(principal, ["customer"]);
    const rows = await this.db
      .select(this.historyFields())
      .from(payments)
      .innerJoin(requests, eq(requests.id, payments.requestId))
      .where(and(eq(requests.customerId, principal.user.id), eq(payments.status, "paid")))
      .orderBy(desc(payments.paidAt), desc(payments.id))
      .limit(11)
      .offset((page - 1) * 10);
    return {
      viewerId: principal.user.id,
      payments: rows.slice(0, 10).map(({ requestNumber, ...row }) => ({
        ...row,
        reference: `AV-${requestNumber.toString().padStart(6, "0")}`,
      })),
      hasNext: rows.length > 10,
      page,
    };
  }

  async invoice(principal: Principal, id: string) {
    workRole(principal, ["customer"]);
    return this.invoiceForCustomer(principal.user.id, id);
  }

  // Used by authenticated invoice routes and the owner-checked email sender.
  async invoiceForCustomer(customerId: string, id: string) {
    const [row] = await this.db
      .select({
        ...this.historyFields(),
        estimateId: payments.estimateId,
        scope: serviceEstimates.scope,
      })
      .from(payments)
      .innerJoin(requests, eq(requests.id, payments.requestId))
      .innerJoin(serviceEstimates, eq(serviceEstimates.id, payments.estimateId))
      .where(
        and(eq(payments.id, id), eq(payments.status, "paid"), eq(requests.customerId, customerId)),
      )
      .limit(1);
    if (!row) throw new AppError(404, "INVOICE_NOT_FOUND", "This paid invoice is not available.");
    const items = await this.db
      .select({
        description: serviceEstimateItems.description,
        quantity: serviceEstimateItems.quantity,
        unitPriceCents: serviceEstimateItems.unitCents,
      })
      .from(serviceEstimateItems)
      .where(eq(serviceEstimateItems.estimateId, row.estimateId))
      .orderBy(serviceEstimateItems.position);
    return { ...row, reference: `AV-${row.requestNumber.toString().padStart(6, "0")}`, items };
  }

  private active(tx: Pick<RequestTransaction, "select">, id: string) {
    return tx
      .select()
      .from(payments)
      .where(and(eq(payments.requestId, id), inArray(payments.status, ["pending", "paid"])))
      .limit(1);
  }

  async detail(principal: Principal, id: string) {
    workRole(principal, ["customer", "staff"]);
    const [request] = await this.db
      .select()
      .from(requests)
      .where(and(eq(requests.id, id), requestScope(principal)));
    if (!request) throw new AppError(404, "REQUEST_NOT_FOUND", "This request is not available.");
    const [payment] = await this.active(this.db, id);
    const estimate =
      request.status === "ready_to_close"
        ? paymentEstimate(await workSnapshot(this.db, id, request))
        : null;
    return {
      viewerId: principal.user.id,
      requestId: id,
      version: request.version,
      requestStatus: request.status,
      canPay: !!estimate && payment?.status !== "paid",
      onlineEnabled: !!this.provider,
      amountCents: estimate?.totalCents ?? payment?.amountCents ?? null,
      currency: estimate?.currency ?? payment?.currency ?? "USD",
      payment: payment
        ? {
            id: payment.id,
            method: payment.method,
            status: payment.status,
            amountCents: payment.amountCents,
            paidAt: payment.paidAt,
          }
        : null,
    };
  }

  private stripe() {
    if (!this.provider)
      throw new AppError(
        503,
        "PAYMENTS_UNAVAILABLE",
        "Online payments are not configured. Please contact our team about paying in cash.",
      );
    return this.provider;
  }

  // The reservation is committed before contacting Stripe. Every retry uses its durable ID.
  private async session(tx: RequestTransaction, payment: Payment): Promise<PaymentSession> {
    const provider = this.stripe();
    if (payment.sessionId) return provider.retrieve(payment.sessionId);
    // Stripe may discard idempotency keys after 24 hours. Never recreate an unresolved old charge.
    if (this.now().getTime() - payment.createdAt.getTime() > 23 * 60 * 60 * 1000)
      throw new AppError(
        409,
        "PAYMENT_RECONCILIATION_REQUIRED",
        "Our team must reconcile this earlier online payment before collecting another payment.",
      );
    const session = await provider.create({
      id: payment.id,
      requestId: payment.requestId,
      amountCents: payment.amountCents,
      currency: payment.currency,
    });
    await tx.update(payments).set({ sessionId: session.id }).where(eq(payments.id, payment.id));
    return session;
  }

  async checkout(principal: Principal, id: string, body: unknown) {
    workRole(principal, ["customer"]);
    this.stripe();
    const input = versionInput.parse(body),
      now = this.now();
    await retryTransaction(() =>
      this.db.transaction(async (tx) => {
        const request = await lockWorkRequest(tx, principal, id, now);
        const [existing] = await this.active(tx, id);
        if (existing?.status === "paid") return;
        if (request.version !== input.expectedRequestVersion || request.status === "closed")
          throw workChanged();
        const estimate = paymentEstimate(await workSnapshot(tx, id, request));
        if (existing) {
          if (existing.estimateId !== estimate.id) throw workChanged();
          return;
        }
        await tx.insert(payments).values({
          requestId: id,
          estimateId: estimate.id,
          amountCents: estimate.totalCents,
          currency: estimate.currency,
          method: "stripe",
          status: "pending",
          createdAt: now,
        });
      }),
    );
    return retryTransaction(() =>
      this.db.transaction(async (tx) => {
        const request = await lockWorkRequest(tx, principal, id, this.now());
        const [payment] = await this.active(tx, id);
        if (!payment) throw workChanged();
        if (payment.status === "paid") return { paid: true };
        const session = await this.session(tx, payment);
        if (this.isPaid(session)) {
          await this.settle(tx, request, payment, session);
          return { paid: true };
        }
        if (session.status === "expired") {
          await tx.update(payments).set({ status: "expired" }).where(eq(payments.id, payment.id));
          return { expired: true };
        }
        // Completion may have changed while the reservation was being prepared.
        const estimate = paymentEstimate(await workSnapshot(tx, id, request));
        if (estimate.id !== payment.estimateId || !session.url || session.status !== "open")
          throw workChanged();
        return { url: session.url };
      }),
    );
  }

  private isPaid(session: PaymentSession) {
    return (
      session.status === "complete" &&
      (session.payment_status === "paid" ||
        (session.payment_status === "no_payment_required" && session.amount_total === 0))
    );
  }

  private validateSession(payment: Payment, session: PaymentSession) {
    if (
      session.metadata?.paymentId !== payment.id ||
      session.metadata?.requestId !== payment.requestId ||
      session.amount_total !== payment.amountCents ||
      session.currency?.toUpperCase() !== payment.currency ||
      (payment.sessionId && payment.sessionId !== session.id)
    )
      throw new AppError(
        409,
        "PAYMENT_MISMATCH",
        "The Stripe payment does not match this request.",
      );
  }

  private async record(
    tx: RequestTransaction,
    request: RequestRow,
    payment: Payment,
    actor?: Principal,
  ) {
    const now = this.now();
    let close = false;
    if (request.status !== "closed") {
      const snapshot = await workSnapshot(tx, request.id, request);
      try {
        close = paymentEstimate(snapshot).id === payment.estimateId;
      } catch (error) {
        if (!(error instanceof AppError && error.status === 409)) throw error;
      }
    }
    const status = close ? "closed" : request.status;
    await tx
      .update(requests)
      .set({ status, version: request.version + 1, updatedAt: now })
      .where(eq(requests.id, request.id));
    const [event] = await tx
      .insert(events)
      .values({
        requestId: request.id,
        requestVersion: request.version + 1,
        eventType: close ? "request_closed" : "payment_received",
        fromStatus: request.status,
        toStatus: status,
        fromPriority: request.priority,
        toPriority: request.priority,
        actorRole: actor?.user.role ?? "staff",
        actorUserId: actor?.user.id ?? null,
        details: {
          actorName: actor?.user.fullName ?? "Stripe",
          paymentId: payment.id,
          paymentMethod: payment.method,
          amountCents: payment.amountCents,
        },
        createdAt: now,
      })
      .returning({ id: events.id });
    await queueWorkflowEmails(
      tx,
      {
        requestId: request.id,
        eventId: event.id,
        customerId: request.customerId,
        customerKind: "customer_payment_confirmed",
        staffKind: "staff_payment_confirmed",
      },
      now,
    );
    await createNotices(
      tx,
      {
        requestId: request.id,
        sourceKey: `event:${event.id}`,
        title: close ? "Payment confirmed — service request closed" : "Service payment received",
        body: "Your service payment has been confirmed.",
        staff: true,
        userIds: [request.customerId],
      },
      now,
      actor?.user.id,
    );
  }

  private async settle(
    tx: RequestTransaction,
    request: RequestRow,
    payment: Payment,
    session: PaymentSession,
  ) {
    this.validateSession(payment, session);
    if (!this.isPaid(session) || payment.status === "paid") return;
    await tx
      .update(payments)
      .set({ status: "paid", sessionId: session.id, paidAt: this.now() })
      .where(eq(payments.id, payment.id));
    await this.record(tx, request, payment);
  }

  async cash(principal: Principal, id: string, body: unknown) {
    workRole(principal, ["staff"]);
    const input = cashInput.parse(body);
    return retryTransaction(() =>
      this.db.transaction(async (tx) => {
        const request = await lockWorkRequest(tx, principal, id, this.now());
        const [existing] = await this.active(tx, id);
        if (existing?.status === "paid") {
          if (
            existing.id === input.operationKey &&
            existing.confirmedBy === principal.user.id &&
            existing.amountCents === input.amountCents &&
            existing.receivedBy === input.receivedBy &&
            existing.note === input.note
          )
            return { paid: true };
          throw new AppError(
            409,
            "ALREADY_PAID",
            "Payment has already been confirmed. Refresh this request.",
          );
        }
        if (request.version !== input.expectedRequestVersion || request.status === "closed")
          throw workChanged();
        const estimate = paymentEstimate(await workSnapshot(tx, id, request));
        if (input.amountCents !== estimate.totalCents)
          throw new AppError(
            400,
            "AMOUNT_MISMATCH",
            "Confirm the full approved estimate amount received in cash.",
          );
        if (existing) {
          const session = await this.session(tx, existing);
          this.validateSession(existing, session);
          if (this.isPaid(session)) {
            await this.settle(tx, request, existing, session);
            return { paid: true, online: true };
          }
          // Expiration fails if payment won the race. No cash is recorded; retry reconciles it.
          const expired =
            session.status === "expired" ? session : await this.stripe().expire(session.id);
          if (expired.status !== "expired") throw workChanged();
          await tx.update(payments).set({ status: "expired" }).where(eq(payments.id, existing.id));
        }
        const [payment] = await tx
          .insert(payments)
          .values({
            id: input.operationKey,
            requestId: id,
            estimateId: estimate.id,
            amountCents: estimate.totalCents,
            currency: estimate.currency,
            method: "cash",
            status: "paid",
            paidAt: this.now(),
            confirmedBy: principal.user.id,
            receivedBy: input.receivedBy,
            note: input.note,
          })
          .returning();
        await this.record(tx, request, payment, principal);
        return { paid: true };
      }),
    );
  }

  async webhook(body: Buffer, signature: string) {
    const event = this.stripe().verify(body, signature);
    if (
      ![
        "checkout.session.completed",
        "checkout.session.async_payment_succeeded",
        "checkout.session.expired",
      ].includes(event.type)
    )
      return;
    const session = event.session;
    // Other applications can share the Stripe account.
    if (!session.metadata?.paymentId || !session.metadata.requestId) return;
    const paymentId = z.uuid().parse(session.metadata.paymentId),
      requestId = z.uuid().parse(session.metadata.requestId);
    await retryTransaction(() =>
      this.db.transaction(async (tx) => {
        const [request] = await tx
          .select()
          .from(requests)
          .where(eq(requests.id, requestId))
          .for("update");
        if (!request)
          throw new AppError(409, "PAYMENT_REQUEST_MISSING", "Payment request is not available.");
        const [payment] = await tx
          .select()
          .from(payments)
          .where(and(eq(payments.id, paymentId), eq(payments.requestId, requestId)));
        if (!payment || payment.method !== "stripe")
          throw new AppError(409, "PAYMENT_NOT_FOUND", "Payment reservation is not available.");
        this.validateSession(payment, session);
        if (this.isPaid(session)) await this.settle(tx, request, payment, session);
        else if (session.status === "expired" && payment.status === "pending")
          await tx
            .update(payments)
            .set({ status: "expired", sessionId: session.id })
            .where(eq(payments.id, payment.id));
      }),
    );
  }
}
