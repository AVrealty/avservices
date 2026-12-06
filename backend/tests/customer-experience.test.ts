import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createCustomerRepository } from "../src/modules/customer/customer.repository.js";
import { CustomerService } from "../src/modules/customer/customer.service.js";
import type { CustomerRepository } from "../src/modules/customer/customer.repository.js";
import { queryDatabase, tableRow } from "./query-db.helpers.js";
import { workFixture, snapshotSteps, partFor, completionFixture } from "./work.helpers.js";
import { serviceRequests, serviceEstimates, serviceEstimateParts } from "../src/db/schema/index.js";
import { makePrincipal, now } from "./requests.helpers.js";
import { createApp } from "../src/app.js";
import type { AuthService } from "../src/modules/auth/auth.service.js";
import { testConfig } from "./helpers.js";
import { AppError } from "../src/middleware/errors.js";
import { createRequestsRepository } from "../src/modules/requests/requests.repository.js";
import { csrfToken } from "../src/modules/auth/crypto.js";

describe("focused customer reads", () => {
  it("returns the assigned technician's contact details only on an owned visit", async () => {
    const f = workFixture();
    const q = queryDatabase([
      {
        match: /from "service_appointments"/,
        rows: [
          [
            f.visit.id,
            f.group.id,
            f.request.id,
            String(f.request.requestNumber),
            "scheduled",
            "ready_for_repair",
            "active",
            "2026-11-06",
            "Alex Technician",
            null,
            "+15125550123",
            "alex@example.test",
            "123 Example St",
            "San Antonio",
            "TX",
            "78253",
            29.4,
            -98.5,
          ],
        ],
      },
      { match: /from "service_assignment_items"/, rows: [[f.itemIds[0], "Electrical"]] },
    ]);
    const result = await createCustomerRepository(q.db).appointment(f.customer, f.visit.id);
    expect(result.technician).toEqual({
      name: "Alex Technician",
      avatarUrl: null,
      phone: "+15125550123",
      email: "alex@example.test",
    });
    expect(q.queries[0].text).toContain('"service_requests"."customer_id" =');
    expect(q.queries[0].text).toContain('"users"."id" = "service_assignments"."technician_id"');
    expect(q.queries[0].params).toContain(f.customer.user.id);
    expect(q.queries[0].params).toContain(f.visit.id);
    expect(q.queries[0].text).not.toContain("auth_identities");
    expect(q.pending).toHaveLength(0);
  });
  it.each(["staff", "technician", "admin"] as const)(
    "rejects %s contact reads through the customer visit endpoint",
    async (role) => {
      const q = queryDatabase();
      await expect(
        createCustomerRepository(q.db).appointment(makePrincipal(role), randomUUID()),
      ).rejects.toMatchObject({ status: 403 });
      expect(q.queries).toHaveLength(0);
    },
  );
  it("uses indexed Central Time boundaries for customer submission-date filters", async () => {
    const q = queryDatabase([{ match: /from "service_requests"/ }]);
    await createRequestsRepository(q.db).list(makePrincipal("customer"), {
      from: "2026-11-01",
      to: "2026-11-01",
      limit: 20,
    });
    expect(q.queries[0].text).toContain("at time zone 'America/Chicago'");
    expect(q.queries[0].text).toContain("interval '1 day'");
    expect(q.queries[0].text).not.toContain('"service_requests"."created_at" at time zone');
  });
  it.each(["staff", "technician", "admin"] as const)(
    "rejects %s before querying customer records",
    async (role) => {
      const q = queryDatabase();
      await expect(
        createCustomerRepository(q.db).overview(makePrincipal(role), randomUUID()),
      ).rejects.toMatchObject({ status: 403 });
      expect(q.queries).toHaveLength(0);
    },
  );

  it("does not read any child data when the request is missing or belongs to someone else", async () => {
    const f = workFixture();
    const q = queryDatabase([{ match: /from "service_requests"/ }]);
    await expect(
      createCustomerRepository(q.db).section(f.customer, f.request.id, "history"),
    ).rejects.toMatchObject({ status: 404 });
    expect(q.queries).toHaveLength(1);
    expect(q.queries[0].text).toContain('"service_requests"."customer_id" =');
    expect(q.queries[0].params).toContain(f.customer.user.id);
  });

  it("loads only the current request state, without original media, history or old estimate lines", async () => {
    const f = workFixture();
    const q = queryDatabase([
      { match: /from "service_requests"/, rows: [tableRow(serviceRequests, f.request)] },
      ...snapshotSteps(f.snapshot),
      {
        match: /from "service_request_items".*inner join "service_categories"/,
        rows: f.itemIds.map((id) => [id, "Electrical"]),
      },
      { match: /from "users"/, rows: [[f.technician.user.id, null]] },
      {
        match: /from "service_appointments"/,
        rows: [[f.visit.id, "2026-11-04", "Alex Technician"]],
      },
    ]);
    const result = await createCustomerRepository(q.db).overview(f.customer, f.request.id);
    expect(result.viewerId).toBe(f.customer.user.id);
    expect(result.services).toHaveLength(2);
    expect(result.assignments[0].name).toBe(f.technician.user.fullName);
    expect(result.nextVisit?.id).toBe(f.visit.id);
    expect(result).not.toHaveProperty("description");
    expect(result).not.toHaveProperty("events");
    for (const table of [
      "service_request_events",
      "service_request_attachments",
      "service_estimate_items",
      "service_report_attachments",
    ])
      expect(q.queries.some((query) => query.text.includes(`from "${table}"`))).toBe(false);
    expect(q.pending).toHaveLength(0);
  });

  it("reads a selected published estimate without request history, assignments or reports", async () => {
    const f = workFixture(),
      part = partFor(f);
    const q = queryDatabase([
      {
        match: /from "service_estimates" inner join "service_requests"/,
        rows: [
          [
            ...tableRow(serviceEstimates, f.estimate),
            f.request.id,
            String(f.request.requestNumber),
            "awaiting_approval",
            f.request.version,
          ],
        ],
      },
      { match: /from "service_estimates"/, rows: [[f.estimate.id]] },
      {
        match: /from "service_request_items"/,
        rows: f.itemIds.map((id) => [id, "Electrical", null]),
      },
      { match: /from "service_estimate_items"/, rows: [["Service work", 1, 25000]] },
      { match: /from "service_estimate_parts"/, rows: [tableRow(serviceEstimateParts, part)] },
    ]);
    const result = await createCustomerRepository(q.db).estimate(f.customer, f.estimate.id);
    expect(result.estimate.items[0].description).toBe("Service work");
    expect(result.currentEstimateId).toBe(f.estimate.id);
    expect(result.estimate).not.toHaveProperty("inspectionHash");
    expect(result.estimate).not.toHaveProperty("createdBy");
    expect(q.queries[0].text).toContain('"service_requests"."customer_id" =');
    expect(q.queries[0].params).toContain("draft");
    expect(
      q.queries.some((query) =>
        /from "service_(?:reports|assignments|request_events)"/.test(query.text),
      ),
    ).toBe(false);
  });

  it.each(["estimate", "appointment"] as const)(
    "scopes a direct %s link to the owning customer",
    async (kind) => {
      const f = workFixture();
      const q = queryDatabase([
        { match: kind === "estimate" ? /from "service_estimates"/ : /from "service_appointments"/ },
      ]);
      await expect(
        createCustomerRepository(q.db)[kind](f.customer, randomUUID()),
      ).rejects.toMatchObject({ status: 404 });
      expect(q.queries[0].params).toContain(f.customer.user.id);
      expect(q.queries[0].text).toContain('"service_requests"."customer_id" =');
    },
  );

  it("returns names, event-time roles and public pictures without internal audit fields", async () => {
    const f = workFixture(),
      id = randomUUID();
    const q = queryDatabase([
      { match: /from "service_requests"/, rows: [tableRow(serviceRequests, f.request)] },
      {
        match: /from "service_request_events"/,
        rows: [
          [
            id,
            5,
            "estimate_approved",
            "awaiting_parts",
            now.toISOString(),
            "customer",
            f.customer.user.id,
            "Bidur Siwakoti",
            "avatars/bidur",
            null,
          ],
        ],
      },
    ]);
    const result = await createCustomerRepository(q.db, "test-cloud").section(
      f.customer,
      f.request.id,
      "history",
    );
    if (!("events" in result) || !result.events) throw new Error("Expected activity history");
    expect(result.events[0].actor).toMatchObject({
      name: "Bidur Siwakoti",
      role: "customer",
      isYou: true,
    });
    expect(result.events[0].actor.avatarUrl).toContain("test-cloud");
    expect(result.events[0]).not.toHaveProperty("details");
    expect(result.events[0]).not.toHaveProperty("actorId");
    expect(result.events[0].actor).not.toHaveProperty("email");
    expect(q.queries[1].text).toContain('"media_assets"."uploaded_by" = "users"."id"');
    expect(q.queries[1].text).toContain("report_draft_saved");
    expect(q.queries[1].text).toContain("actorName");
  });

  it("shares only staff-approved completion summaries and explicitly selected evidence", async () => {
    const f = completionFixture();
    const q = queryDatabase([
      { match: /from "service_requests"/, rows: [tableRow(serviceRequests, f.request)] },
      ...snapshotSteps(f.snapshot),
      { match: /from "service_request_items"/, rows: f.itemIds.map((id) => [id, "Electrical"]) },
      {
        match: /from "service_report_attachments"/,
        rows: [["shared-file", f.completion.id, "completed.jpg", "image"]],
      },
    ]);
    const result = await createCustomerRepository(q.db).section(
      f.customer,
      f.request.id,
      "completions",
    );
    if (!("completions" in result) || !result.completions)
      throw new Error("Expected completion summaries");
    expect(result.completions[0].summary).toBe(f.completion.customerSummary);
    expect(result.completions[0]).not.toHaveProperty("findings");
    expect(result.completions[0]).not.toHaveProperty("reviewNote");
    const query = q.queries.at(-1)!;
    expect(query.text).toContain('"service_report_attachments"."customer_visible" =');
    expect(query.params).toContain(true);
    expect(query.params).toContain("authenticated");
  });

  it("retains a truthful role fallback after an actor is deleted and paginates history", async () => {
    const f = workFixture();
    const rows = Array.from({ length: 21 }, (_, index) => [
      randomUUID(),
      40 - index,
      "review_started",
      "under_review",
      now.toISOString(),
      "staff",
      null,
      null,
      null,
      null,
    ]);
    const q = queryDatabase([
      { match: /from "service_requests"/, rows: [tableRow(serviceRequests, f.request)] },
      { match: /from "service_request_events"/, rows },
    ]);
    const result = await createCustomerRepository(q.db).section(
      f.customer,
      f.request.id,
      "history",
      41,
    );
    if (!("events" in result) || !result.events) throw new Error("Expected activity history");
    expect(result.events).toHaveLength(20);
    expect(result.events[0].actor).toMatchObject({
      name: "Former staff member",
      avatarUrl: null,
      isYou: false,
    });
    expect(result.nextBefore).toBe(21);
    expect(q.queries[1].params).toContain(41);
    expect(q.queries[1].text).toContain('"service_request_events"."request_version" <');
  });
});

describe("customer action and HTTP boundaries", () => {
  function harness(role: "customer" | "staff" = "customer") {
    const principal = makePrincipal(role),
      config = testConfig();
    const reads = {
      overview: vi.fn().mockResolvedValue({ id: randomUUID(), viewerId: principal.user.id }),
      section: vi.fn().mockResolvedValue({ events: [], nextBefore: null }),
      estimate: vi.fn(),
      appointment: vi.fn(),
    };
    const mutations = { mutate: vi.fn().mockResolvedValue({ replayed: false }) };
    const service = new CustomerService(reads as unknown as CustomerRepository, mutations);
    const auth = { authenticate: vi.fn().mockResolvedValue(principal) } as unknown as AuthService;
    return {
      principal,
      config,
      reads,
      mutations,
      service,
      app: createApp(config, auth, null, undefined, { customer: service }),
    };
  }
  it("rejects staff operations at the customer action endpoint", async () => {
    const h = harness();
    const result = await request(h.app)
      .post(`/api/v1/customer/requests/${randomUUID()}/actions`)
      .set("Origin", h.config.APP_URL)
      .set("X-CSRF-Token", "invalid")
      .send({
        action: "close_request",
        operationKey: randomUUID(),
        expectedRequestVersion: 1,
        note: "",
      });
    expect(result.status).toBe(403);
    await expect(
      h.service.act(h.principal, randomUUID(), {
        action: "close_request",
        operationKey: randomUUID(),
        expectedRequestVersion: 1,
        note: "",
      }),
    ).rejects.toMatchObject({ status: 403 });
    expect(h.mutations.mutate).not.toHaveBeenCalled();
  });
  it("rejects a different role before executing any customer reads", async () => {
    const h = harness("staff");
    expect(
      (await request(h.app).get(`/api/v1/customer/requests/${randomUUID()}/overview`)).status,
    ).toBe(403);
    expect(h.reads.overview).not.toHaveBeenCalled();
  });
  it("validates direct IDs and section names before reading records", async () => {
    const h = harness();
    expect((await request(h.app).get("/api/v1/customer/estimates/not-an-id")).status).toBe(400);
    expect(
      (await request(h.app).get(`/api/v1/customer/requests/${randomUUID()}/sections/private-notes`))
        .status,
    ).toBe(400);
    expect(h.reads.estimate).not.toHaveBeenCalled();
    expect(h.reads.section).not.toHaveBeenCalled();
  });
  it("uses the existing transaction, expected versions and replay hash without loading the full request", async () => {
    const h = harness(),
      requestId = randomUUID();
    const body = {
      action: "estimate_decide",
      operationKey: randomUUID(),
      expectedRequestVersion: 7,
      id: randomUUID(),
      expectedVersion: 2,
      decision: "accept",
      note: "",
    };
    await h.service.act(h.principal, requestId, body);
    await h.service.act(h.principal, requestId, body);
    expect(h.mutations.mutate.mock.calls[0][2]).toEqual(body);
    expect(h.mutations.mutate.mock.calls[0][3]).toBe(h.mutations.mutate.mock.calls[1][3]);
    h.mutations.mutate.mockRejectedValueOnce(
      new AppError(409, "SERVICE_CHANGED", "Refresh this request."),
    );
    await expect(h.service.act(h.principal, requestId, body)).rejects.toMatchObject({
      status: 409,
    });
  });
  it("accepts a CSRF-protected action and returns focused feedback", async () => {
    const h = harness(),
      requestId = randomUUID();
    h.reads.overview.mockResolvedValue({ id: requestId, viewerId: h.principal.user.id });
    const response = await request(h.app)
      .post(`/api/v1/customer/requests/${requestId}/actions`)
      .set("Origin", h.config.APP_URL)
      .set("X-CSRF-Token", csrfToken(h.principal.sessionId, h.config.CSRF_SECRET))
      .send({
        action: "estimate_decide",
        operationKey: randomUUID(),
        expectedRequestVersion: 7,
        id: randomUUID(),
        expectedVersion: 2,
        decision: "accept",
        note: "",
      });
    expect(response.status).toBe(200);
    expect(response.body.message).toBe("Estimate approved.");
    expect(response.body.overview.id).toBe(requestId);
    expect(response.body).not.toHaveProperty("request");
    expect(response.body).not.toHaveProperty("work");
  });
});
