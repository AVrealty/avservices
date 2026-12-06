import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import Stripe from "stripe";
import * as schema from "../src/db/schema/index.js";
import { PaymentsService } from "../src/modules/payments/payments.service.js";
import {
  createStripeProvider,
  type PaymentProvider,
  type PaymentSession,
} from "../src/services/payments/stripe.provider.js";
import { paymentEstimate } from "../src/modules/payments/payments.policy.js";
import { createWorkMutations } from "../src/modules/work/work.mutation.repository.js";
import { workCommand } from "../src/modules/work/work.validation.js";
import { completionFixture, snapshotSteps, actorSteps } from "./work.helpers.js";
import { queryDatabase, tableRow } from "./query-db.helpers.js";
import { now } from "./requests.helpers.js";
import { testConfig } from "./helpers.js";
import request from "supertest";
import { requestHarness } from "./requests.helpers.js";
import { AppError } from "../src/middleware/errors.js";

function fixture() {
  const f = completionFixture(true);
  const payment: typeof schema.servicePayments.$inferSelect = {
    id: randomUUID(),
    requestId: f.request.id,
    estimateId: f.estimate.id,
    amountCents: f.estimate.totalCents,
    currency: "USD",
    method: "stripe",
    status: "pending",
    sessionId: "cs_test_payment",
    confirmedBy: null,
    receivedBy: null,
    note: "",
    paidAt: null,
    createdAt: now,
  };
  const session: PaymentSession = {
    id: payment.sessionId!,
    url: "https://checkout.stripe.com/c/pay/test",
    status: "complete",
    payment_status: "paid",
    amount_total: payment.amountCents,
    currency: "usd",
    metadata: { paymentId: payment.id, requestId: f.request.id },
    livemode: false,
  };
  const provider = {
    create: vi.fn<PaymentProvider["create"]>().mockResolvedValue(session),
    retrieve: vi.fn<PaymentProvider["retrieve"]>().mockResolvedValue(session),
    expire: vi
      .fn<PaymentProvider["expire"]>()
      .mockResolvedValue({ ...session, status: "expired", payment_status: "unpaid" }),
    verify: vi
      .fn<PaymentProvider["verify"]>()
      .mockReturnValue({ type: "checkout.session.completed", session, live: false }),
  };
  const cash = {
    operationKey: randomUUID(),
    expectedRequestVersion: f.request.version,
    amountCents: payment.amountCents,
    receivedBy: "Alex Technician",
    note: "Paid by parent at the service address",
  };
  const requestStep = {
    match: /from "service_requests".*for update/,
    rows: [tableRow(schema.serviceRequests, f.request)],
  };
  const active = (row: typeof payment | null = payment) => ({
    match: /from "service_payments"/,
    rows: row ? [tableRow(schema.servicePayments, row)] : [],
  });
  const record = (notify = false) => [
    ...snapshotSteps(f.snapshot),
    { match: /update "service_requests"/ },
    { match: /insert into "service_request_events"/, rows: [[randomUUID()]] },
    {
      match: /select "id", "role", "email" from "users"/,
      rows: notify
        ? [
            [f.customer.user.id, "customer", f.customer.user.email],
            [f.principal.user.id, "staff", f.principal.user.email],
          ]
        : [],
    },
    ...(notify ? [{ match: /insert into "notification_outbox"/ }] : []),
    { match: /select "id" from "users"/, rows: [] },
  ];
  return { ...f, payment, session, provider, cash, requestStep, active, record };
}

describe("payment collection and ticket closure", () => {
  it("closes after a revised customer confirmation when payment was already received", async () => {
    const f = fixture();
    const feedback = [...f.snapshot.feedback];
    f.snapshot.feedback = [];
    const paid = { ...f.payment, status: "paid" as const, paidAt: now };
    const q = queryDatabase([
      ...actorSteps(f.customer),
      f.requestStep,
      { match: /from "service_request_events"/, rows: [] },
      ...snapshotSteps(f.snapshot),
      {
        match: /from "service_reports".*for share/,
        rows: [tableRow(schema.serviceReports, f.completion)],
      },
      {
        match: /insert into "service_completion_responses"/,
        rows: feedback.map((row) => tableRow(schema.serviceCompletionResponses, row)),
      },
      f.active(paid),
      ...snapshotSteps({ ...f.snapshot, feedback }),
      { match: /update "service_requests"/ },
      { match: /insert into "service_request_events"/, rows: [[randomUUID()]] },
      { match: /select "id", "role", "email" from "users"/, rows: [] },
      { match: /select "id" from "users"/, rows: [] },
    ]);
    await createWorkMutations(q.db).mutate(
      f.customer,
      f.request.id,
      workCommand.parse({
        action: "completion_respond",
        id: f.completion.id,
        expectedVersion: f.completion.version,
        requestItemIds: f.itemIds,
        decision: "confirmed",
        note: "",
        operationKey: randomUUID(),
        expectedRequestVersion: f.request.version,
      }),
      "a".repeat(64),
      now,
    );
    expect(q.queries.find((row) => /update "service_requests"/.test(row.text))?.params).toContain(
      "closed",
    );
    expect(q.pending).toHaveLength(0);
  });
  it("requires login, CSRF and ownership for browser payment routes while verifying originless Stripe webhooks", async () => {
    const f = fixture(),
      q = queryDatabase(),
      service = new PaymentsService(q.db, f.provider, () => now);
    const h = await requestHarness(undefined, { payments: service });
    const path = `/api/v1/payments/requests/${f.request.id}/payment`;
    expect((await request(h.app).get(path)).status).toBe(401);
    const login = await h.login("customer");
    expect(
      (
        await request(h.app)
          .post(`${path}/checkout`)
          .set("Cookie", login.cookie)
          .set("Origin", "http://localhost:5173")
          .send({ expectedRequestVersion: 1 })
      ).status,
    ).toBe(403);
    expect(q.queries).toHaveLength(0);
    f.provider.verify.mockImplementation(() => {
      throw new AppError(400, "INVALID_SIGNATURE", "Invalid signature");
    });
    expect((await request(h.app).post("/api/v1/payments/stripe/webhook").send({})).status).toBe(
      400,
    );
    expect(f.provider.verify).toHaveBeenCalled();
    expect(Buffer.isBuffer(f.provider.verify.mock.calls[0][0])).toBe(true);
    expect(q.queries).toHaveLength(0);
  });

  it("hides another customer's payment details and rejects stale versions", async () => {
    const f = fixture(),
      q = queryDatabase([{ match: /from "service_requests"/, rows: [] }]);
    await expect(
      new PaymentsService(q.db, f.provider).detail(f.customer, f.request.id),
    ).rejects.toMatchObject({ status: 404 });
    expect(q.queries[0].params).toContain(f.customer.user.id);
    const stale = queryDatabase([...actorSteps(f.customer), f.requestStep, f.active(null)]);
    await expect(
      new PaymentsService(stale.db, f.provider, () => now).checkout(f.customer, f.request.id, {
        expectedRequestVersion: f.request.version + 1,
      }),
    ).rejects.toMatchObject({ code: "SERVICE_CHANGED" });
    expect(f.provider.create).not.toHaveBeenCalled();
  });

  it("commits a reservation before creating checkout and recovers a provider timeout using the same durable ID", async () => {
    const f = fixture();
    f.payment.sessionId = null;
    f.session.status = "open";
    f.session.payment_status = "unpaid";
    f.provider.create
      .mockRejectedValueOnce(new Error("Provider timeout"))
      .mockResolvedValue(f.session);
    const locked = () => [...actorSteps(f.customer), f.requestStep, f.active()];
    const q = queryDatabase([
      ...locked(),
      ...snapshotSteps(f.snapshot),
      ...locked(),
      ...locked(),
      ...snapshotSteps(f.snapshot),
      ...locked(),
      { match: /update "service_payments"/ },
      ...snapshotSteps(f.snapshot),
    ]);
    const service = new PaymentsService(q.db, f.provider, () => now);
    await expect(
      service.checkout(f.customer, f.request.id, { expectedRequestVersion: f.request.version }),
    ).rejects.toThrow("Provider timeout");
    expect(q.queries.some((row) => row.text === "commit")).toBe(true);
    await expect(
      service.checkout(f.customer, f.request.id, { expectedRequestVersion: f.request.version }),
    ).resolves.toEqual({ url: f.session.url });
    expect(f.provider.create).toHaveBeenCalledTimes(2);
    expect(f.provider.create.mock.calls[0][0]).toEqual(f.provider.create.mock.calls[1][0]);
    expect(f.provider.create.mock.calls[0][0].amountCents).toBe(f.estimate.totalCents);
    expect(q.pending).toHaveLength(0);
  });

  it("replays a staff cash confirmation after closure without duplicate records", async () => {
    const f = fixture();
    const paid = {
      ...f.payment,
      id: f.cash.operationKey,
      method: "cash" as const,
      status: "paid" as const,
      confirmedBy: f.principal.user.id,
      receivedBy: f.cash.receivedBy,
      note: f.cash.note,
    };
    const q = queryDatabase([
      ...actorSteps(f.principal),
      {
        ...f.requestStep,
        rows: [tableRow(schema.serviceRequests, { ...f.request, status: "closed" })],
      },
      f.active(paid),
    ]);
    await expect(
      new PaymentsService(q.db, null, () => now).cash(f.principal, f.request.id, f.cash),
    ).resolves.toEqual({ paid: true });
    expect(
      q.queries.some((row) => /insert|update/.test(row.text) && !/for update/.test(row.text)),
    ).toBe(false);
  });
  it("retains staff review and customer confirmation gates", () => {
    const f = completionFixture(false);
    expect(() => paymentEstimate(f.snapshot)).toThrow(/customer must confirm/);
    f.snapshot.completion[0].report.status = "submitted";
    expect(() => paymentEstimate(f.snapshot)).toThrow(/Accept completion reports/);
  });

  it.each(["customer", "technician", "admin"] as const)(
    "rejects %s cash confirmation before any database or provider access",
    async (role) => {
      const f = fixture(),
        q = queryDatabase();
      await expect(
        new PaymentsService(q.db, f.provider).cash(
          { ...f.customer, user: { ...f.customer.user, role } },
          f.request.id,
          f.cash,
        ),
      ).rejects.toMatchObject({ status: 403 });
      expect(q.queries).toHaveLength(0);
      expect(f.provider.retrieve).not.toHaveBeenCalled();
    },
  );

  it("blocks legacy manual closure of an unpaid ticket", async () => {
    const f = fixture(),
      q = queryDatabase([
        ...actorSteps(f.principal),
        f.requestStep,
        { match: /from "service_request_events"/, rows: [] },
        ...snapshotSteps(f.snapshot),
        f.active(null),
      ]);
    await expect(
      createWorkMutations(q.db).mutate(
        f.principal,
        f.request.id,
        workCommand.parse({
          action: "close_request",
          note: "",
          operationKey: randomUUID(),
          expectedRequestVersion: f.request.version,
        }),
        "a".repeat(64),
        now,
      ),
    ).rejects.toMatchObject({ code: "PAYMENT_REQUIRED" });
    expect(q.queries.at(-1)?.text).toBe("rollback");
  });

  it("uses a signed paid session to close once and ignores duplicate delivery", async () => {
    const f = fixture(),
      paid = { ...f.payment, status: "paid" as const, paidAt: now };
    const q = queryDatabase([
      f.requestStep,
      f.active(),
      { match: /update "service_payments"/ },
      ...f.record(true),
      {
        ...f.requestStep,
        rows: [
          tableRow(schema.serviceRequests, {
            ...f.request,
            status: "closed",
            version: f.request.version + 1,
          }),
        ],
      },
      f.active(paid),
    ]);
    const service = new PaymentsService(q.db, f.provider, () => now);
    await service.webhook(Buffer.from("signed payload"), "signature");
    await service.webhook(Buffer.from("signed payload"), "signature");
    const jobs = q.queries.filter((row) => /insert into "notification_outbox"/.test(row.text));
    expect(jobs).toHaveLength(1);
    expect(jobs[0].params.filter((value) => value === "sms")).toHaveLength(1);
    expect(jobs[0].params).toContain("staff_payment_confirmed");
    expect(jobs[0].params).not.toContain("customer_request_closed");
    expect(
      q.queries.filter((row) => /insert into "service_request_events"/.test(row.text)),
    ).toHaveLength(1);
    expect(q.queries.find((row) => /update "service_requests"/.test(row.text))?.params).toContain(
      "closed",
    );
    expect(q.pending).toHaveLength(0);
  });

  it.each(["unpaid", "amount", "currency", "metadata"])(
    "does not confirm a %s session",
    async (kind) => {
      const f = fixture();
      if (kind === "unpaid") f.session.payment_status = "unpaid";
      if (kind === "amount") f.session.amount_total! += 1;
      if (kind === "currency") f.session.currency = "eur";
      if (kind === "metadata") f.session.metadata!.paymentId = randomUUID();
      const q = queryDatabase([f.requestStep, f.active()]);
      const result = new PaymentsService(q.db, f.provider, () => now).webhook(
        Buffer.from("payload"),
        "signature",
      );
      if (kind === "unpaid") await result;
      else await expect(result).rejects.toMatchObject({ code: "PAYMENT_MISMATCH" });
      expect(q.queries.some((row) => /update "service_(payments|requests)"/.test(row.text))).toBe(
        false,
      );
    },
  );

  it("records staff-confirmed cash with the receiver and closes atomically", async () => {
    const f = fixture(),
      cashRow = {
        ...f.payment,
        id: f.cash.operationKey,
        method: "cash" as const,
        status: "paid" as const,
        confirmedBy: f.principal.user.id,
        receivedBy: f.cash.receivedBy,
        note: f.cash.note,
        paidAt: now,
        sessionId: null,
      };
    const q = queryDatabase([
      ...actorSteps(f.principal),
      f.requestStep,
      f.active(null),
      ...snapshotSteps(f.snapshot),
      {
        match: /insert into "service_payments"/,
        rows: [tableRow(schema.servicePayments, cashRow)],
      },
      ...f.record(),
    ]);
    await new PaymentsService(q.db, null, () => now).cash(f.principal, f.request.id, f.cash);
    const insert = q.queries.find((row) => /insert into "service_payments"/.test(row.text));
    expect(insert?.params).toContain(f.principal.user.id);
    expect(insert?.params).toContain("Alex Technician");
    expect(q.queries.find((row) => /update "service_requests"/.test(row.text))?.params).toContain(
      "closed",
    );
    expect(q.pending).toHaveLength(0);
  });

  it("rejects partial cash payments", async () => {
    const f = fixture(),
      q = queryDatabase([
        ...actorSteps(f.principal),
        f.requestStep,
        f.active(null),
        ...snapshotSteps(f.snapshot),
      ]);
    await expect(
      new PaymentsService(q.db, null, () => now).cash(f.principal, f.request.id, {
        ...f.cash,
        amountCents: f.cash.amountCents - 1,
      }),
    ).rejects.toMatchObject({ code: "AMOUNT_MISMATCH" });
    expect(q.queries.at(-1)?.text).toBe("rollback");
  });

  it("expires an open online checkout before recording cash", async () => {
    const f = fixture();
    f.session.status = "open";
    f.session.payment_status = "unpaid";
    const cashRow = {
      ...f.payment,
      id: f.cash.operationKey,
      method: "cash" as const,
      status: "paid" as const,
    };
    const q = queryDatabase([
      ...actorSteps(f.principal),
      f.requestStep,
      f.active(),
      ...snapshotSteps(f.snapshot),
      { match: /update "service_payments"/ },
      {
        match: /insert into "service_payments"/,
        rows: [tableRow(schema.servicePayments, cashRow)],
      },
      ...f.record(),
    ]);
    await new PaymentsService(q.db, f.provider, () => now).cash(f.principal, f.request.id, f.cash);
    expect(f.provider.expire).toHaveBeenCalledWith(f.session.id);
    expect(q.pending).toHaveLength(0);
  });

  it("reconciles an already paid checkout instead of recording cash", async () => {
    const f = fixture(),
      q = queryDatabase([
        ...actorSteps(f.principal),
        f.requestStep,
        f.active(),
        ...snapshotSteps(f.snapshot),
        { match: /update "service_payments"/ },
        ...f.record(),
      ]);
    await expect(
      new PaymentsService(q.db, f.provider, () => now).cash(f.principal, f.request.id, f.cash),
    ).resolves.toEqual({ paid: true, online: true });
    expect(q.queries.some((row) => /insert into "service_payments"/.test(row.text))).toBe(false);
    expect(f.provider.expire).not.toHaveBeenCalled();
  });

  it("does not close when a new completion issue exists before webhook delivery", async () => {
    const f = fixture();
    f.snapshot.feedback[0].decision = "issue_reported";
    const q = queryDatabase([
      f.requestStep,
      f.active(),
      { match: /update "service_payments"/ },
      ...f.record(),
    ]);
    await new PaymentsService(q.db, f.provider, () => now).webhook(
      Buffer.from("payload"),
      "signature",
    );
    expect(
      q.queries.find((row) => /update "service_requests"/.test(row.text))?.params,
    ).not.toContain("closed");
    expect(
      q.queries.find((row) => /insert into "service_request_events"/.test(row.text))?.params,
    ).toContain("payment_received");
  });

  it("verifies raw Stripe bytes, timestamp, signature and test/live mode", () => {
    const secret = "whsec_unit_test_secret",
      config = {
        ...testConfig(),
        STRIPE_SECRET_KEY: "sk_test_unit_test",
        STRIPE_WEBHOOK_SECRET: secret,
      };
    const provider = createStripeProvider(config)!;
    const body = JSON.stringify({
      id: "evt_test",
      object: "event",
      type: "checkout.session.completed",
      livemode: false,
      data: { object: { id: "cs_test" } },
    });
    const header = Stripe.webhooks.generateTestHeaderString({ payload: body, secret });
    expect(provider.verify(Buffer.from(body), header).type).toBe("checkout.session.completed");
    expect(() => provider.verify(Buffer.from(body + " "), header)).toThrow(/signature/);
    expect(() => provider.verify(Buffer.from(body), "invalid")).toThrow(/signature/);
    const live = body.replace('"livemode":false', '"livemode":true');
    expect(() =>
      provider.verify(
        Buffer.from(live),
        Stripe.webhooks.generateTestHeaderString({ payload: live, secret }),
      ),
    ).toThrow(/signature/);
  });
});
