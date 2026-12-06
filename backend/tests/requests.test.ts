import { randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { AppError } from "../src/middleware/errors.js";
import {
  createRequestSchema,
  requestHash,
  requestLimits,
  uploadInputSchema,
  decodeRequestCursor,
  encodeRequestCursor,
  listQuerySchema,
} from "../src/modules/requests/requests.validation.js";
import {
  makeInput,
  makeIntent,
  makePrincipal,
  makeRow,
  now,
  requestHarness,
  requestMocks,
} from "./requests.helpers.js";

describe("request validation", () => {
  it("accepts several service types with one required common description", () => {
    const input = makeInput();
    expect(createRequestSchema.parse(input).categoryIds).toEqual(["appliances", "electrical"]);
    expect(createRequestSchema.parse(input).description).toBe(input.description);
    expect(createRequestSchema.parse({ ...input, priority: undefined }).priority).toBe("normal");
    expect(requestHash(createRequestSchema.parse({ ...input, city: " San Antonio " }))).toBe(
      requestHash(createRequestSchema.parse(input)),
    );
  });
  it("rejects duplicate/excessive categories, missing descriptions, invalid coordinates, mass assignment and per-service evidence mappings", () => {
    const input = makeInput();
    for (const invalid of [
      { categoryIds: [] },
      { categoryIds: Array.from({ length: 11 }, (_, index) => `service-${index}`) },
      { categoryIds: ["plumbing", "plumbing"] },
      { customerId: randomUUID() },
      { status: "under_review" },
      { location: { latitude: 91, longitude: 0 } },
      { location: { latitude: 0, longitude: Infinity } },
      { description: " " },
      { description: "a".repeat(2001) },
      { description: undefined },
      { items: [{ categoryId: "electrical", description: "Separate description" }] },
      { priority: "emergency" },
      { attachments: [{ uploadIntentId: randomUUID(), clientItemKey: randomUUID() }] },
    ])
      expect(createRequestSchema.safeParse({ ...input, ...invalid }).success).toBe(false);
  });
  it("enforces exact 20/200 MB boundaries and rejects mismatched file types", () => {
    const base = {
      draftKey: randomUUID(),
      clientFileKey: randomUUID(),
      filename: "image.png",
      mimeType: "image/png",
      sizeBytes: requestLimits.imageBytes,
    };
    expect(uploadInputSchema.safeParse(base).success).toBe(true);
    expect(uploadInputSchema.safeParse({ ...base, sizeBytes: base.sizeBytes + 1 }).success).toBe(
      false,
    );
    expect(
      uploadInputSchema.safeParse({
        ...base,
        filename: "video.mp4",
        mimeType: "video/mp4",
        sizeBytes: requestLimits.videoBytes,
      }).success,
    ).toBe(true);
    expect(uploadInputSchema.safeParse({ ...base, filename: "video.mp4" }).success).toBe(false);
    expect(uploadInputSchema.safeParse({ ...base, sizeBytes: 0 }).success).toBe(false);
    expect(requestLimits.totalBytes).toBe(6 * requestLimits.videoBytes);
  });
  it("bounds pagination, dates and cursors", () => {
    const id = randomUUID();
    expect(decodeRequestCursor(encodeRequestCursor(now, id))).toEqual({
      id,
      createdAt: now.toISOString(),
    });
    expect(() => decodeRequestCursor("not-json")).toThrow();
    expect(listQuerySchema.safeParse({ limit: 51 }).success).toBe(false);
    expect(listQuerySchema.safeParse({ from: "2026-11-04", to: "2026-11-03" }).success).toBe(false);
    expect(listQuerySchema.safeParse({ customerId: id }).success).toBe(false);
  });
});

describe("request HTTP permissions and submission", () => {
  it("provides the active catalogue publicly and authenticates every request workspace", async () => {
    const h = await requestHarness();
    expect((await request(h.app).get("/api/v1/services")).body.limits.totalBytes).toBe(
      requestLimits.totalBytes,
    );
    for (const path of [
      "/customer/requests",
      "/staff/request-summary",
      `/requests/${randomUUID()}/attachments/${randomUUID()}/content`,
    ])
      expect((await request(h.app).get(`/api/v1${path}`)).status).toBe(401);
    expect(h.repo.list).not.toHaveBeenCalled();
  });
  it("accepts ten service types with a full-size common description, applies CSRF and reports idempotent replay", async () => {
    const h = await requestHarness(),
      customer = await h.login("customer");
    const input = makeInput();
    input.categoryIds = Array.from({ length: 10 }, (_, index) => `service-${index}`);
    input.description = "a".repeat(2000);
    const submit = (csrf: string, body = input) =>
      request(h.app)
        .post("/api/v1/requests")
        .set("Origin", "http://localhost:5173")
        .set("Cookie", customer.cookie)
        .set("X-CSRF-Token", csrf)
        .send(body);
    expect((await submit("bad")).status).toBe(403);
    expect(h.repo.create).not.toHaveBeenCalled();
    const saved = await submit(customer.csrf);
    expect(saved.status).toBe(201);
    expect(saved.body.request).toMatchObject({
      reference: "AV-000001",
      priority: "high",
      itemCount: 10,
    });
    expect(h.repo.create.mock.calls[0][0].user.id).toBe(customer.user.id);
    expect(h.repo.create.mock.calls[0][3]).toEqual(["staff@example.test"]);
    h.repo.create.mockResolvedValueOnce({ request: makeRow(customer.user.id), replayed: true });
    expect((await submit(customer.csrf)).status).toBe(200);
    expect((await submit(customer.csrf, { ...input, categoryIds: [] })).status).toBe(400);
  });
  it.each(["technician", "staff", "admin"] as const)(
    "blocks %s from creating customer requests or upload signatures",
    async (role) => {
      const h = await requestHarness(),
        session = await h.login(role);
      for (const path of ["/requests", "/request-uploads"])
        expect(
          (
            await request(h.app)
              .post(`/api/v1${path}`)
              .set("Origin", "http://localhost:5173")
              .set("Cookie", session.cookie)
              .set("X-CSRF-Token", session.csrf)
              .send(makeInput())
          ).status,
        ).toBe(403);
      expect(h.repo.create).not.toHaveBeenCalled();
      expect(h.provider.sign).not.toHaveBeenCalled();
    },
  );
  it("keeps staff operations unavailable to admin and customer, checks exact role routes, and forwards version and priority for staff", async () => {
    const h = await requestHarness(),
      row = makeRow();
    h.repo.detail.mockResolvedValue({
      request: row,
      customer: { fullName: "Customer", email: "customer@example.test", phone: null },
      items: [],
      attachments: [],
      events: [],
    });
    for (const role of ["customer", "admin", "staff"] as const) {
      const session = await h.login(role);
      const result = await request(h.app)
        .post(`/api/v1/staff/requests/${row.id}/start-review`)
        .set("Origin", "http://localhost:5173")
        .set("Cookie", session.cookie)
        .set("X-CSRF-Token", session.csrf)
        .send({ expectedVersion: 1, priority: "normal" });
      expect(result.status).toBe(role === "staff" ? 200 : 403);
      expect(
        (await request(h.app).get(`/api/v1/${role}/requests`).set("Cookie", session.cookie)).status,
      ).toBe(200);
      expect(
        (await request(h.app).get("/api/v1/technician/requests").set("Cookie", session.cookie))
          .status,
      ).toBe(404);
    }
    expect(h.repo.review).toHaveBeenCalledOnce();
    expect(h.repo.review.mock.calls[0].slice(1)).toEqual([row.id, 1, "normal", now]);
  });
  it("rejects suspended, revoked and password-change-only sessions before accessing requests", async () => {
    const h = await requestHarness(),
      session = await h.login("staff");
    h.authRepo.onboarding.set(session.user.id, {
      expiresAt: new Date(Date.now() + 60_000),
      updatedAt: new Date(),
    });
    expect(
      (await request(h.app).get("/api/v1/staff/requests").set("Cookie", session.cookie)).status,
    ).toBe(403);
    h.authRepo.onboarding.clear();
    session.user.accountStatus = "suspended";
    expect(
      (await request(h.app).get("/api/v1/staff/requests").set("Cookie", session.cookie)).status,
    ).toBe(403);
    session.user.accountStatus = "active";
    for (const active of h.authRepo.sessions.values()) active.revoked = true;
    expect(
      (await request(h.app).get("/api/v1/staff/requests").set("Cookie", session.cookie)).status,
    ).toBe(401);
    expect(h.repo.list).not.toHaveBeenCalled();
  });
});

describe("request evidence and safe projections", () => {
  it("preserves historical item descriptions and shared notes as one common description", async () => {
    const h = requestMocks(),
      principal = makePrincipal(),
      row = { ...makeRow(), description: null, notes: "Use side entrance" };
    const legacyItems = [
      {
        id: randomUUID(),
        requestId: row.id,
        clientItemKey: randomUUID(),
        categoryId: "appliances",
        categoryName: "Appliance Repair",
        description: "Fridge is not cooling",
        position: 0,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: randomUUID(),
        requestId: row.id,
        clientItemKey: randomUUID(),
        categoryId: "electrical",
        categoryName: "Electrical",
        description: "Install panel",
        position: 1,
        createdAt: now,
        updatedAt: now,
      },
    ];
    h.repo.detail.mockResolvedValue({
      request: row,
      customer: { fullName: "Customer", email: "customer@example.test", phone: null },
      items: legacyItems.map((item) => ({
        ...item,
        inspectionRequired: true,
        workStartedAt: null,
        workEstimateId: null,
      })),
      attachments: [],
      events: [],
    });
    const result = (await h.service.detail(principal, row.id)).request;
    expect(result.description).toBe(
      "Appliance Repair: Fridge is not cooling\n\nElectrical: Install panel\n\nUse side entrance",
    );
    expect(result.items).toHaveLength(2);
    expect(result.items[0]).not.toHaveProperty("description");
    h.repo.detail.mockResolvedValue({
      request: { ...row, description: "One new common description" },
      customer: { fullName: "Customer", email: "customer@example.test", phone: null },
      items: legacyItems.map((item) => ({
        ...item,
        inspectionRequired: true,
        workStartedAt: null,
        workEstimateId: null,
      })),
      attachments: [],
      events: [],
    });
    expect((await h.service.detail(principal, row.id)).request.description).toBe(
      "One new common description",
    );
  });
  it("strips internal identifiers and customer contact from customer responses", async () => {
    const h = requestMocks(),
      principal = makePrincipal(),
      row = makeRow(principal.user.id);
    h.repo.detail.mockResolvedValue({
      request: row,
      customer: { fullName: "Private", email: "private@example.test", phone: null },
      items: [],
      attachments: [],
      events: [],
    });
    const customer = (await h.service.detail(principal, row.id)).request;
    for (const field of ["payloadHash", "submissionKey", "customerId", "customer"])
      expect(customer).not.toHaveProperty(field);
    expect(
      (await h.service.detail(makePrincipal("staff"), row.id)).request.customer,
    ).toHaveProperty("email", "private@example.test");
    h.repo.detail.mockResolvedValue(null);
    await expect(h.service.detail(principal, randomUUID())).rejects.toMatchObject({ status: 404 });
  });
  it("checks scoped metadata before reading private media and preserves video byte ranges", async () => {
    const h = await requestHarness(),
      session = await h.login("customer"),
      row = makeRow(),
      intent = makeIntent(),
      assetId = randomUUID();
    const path = `/api/v1/requests/${row.id}/attachments/${assetId}/content`;
    expect((await request(h.app).get(path).set("Cookie", session.cookie)).status).toBe(404);
    expect(h.provider.read).not.toHaveBeenCalled();
    h.repo.attachment.mockResolvedValue({
      filename: "heater.mp4",
      asset: {
        id: assetId,
        uploadedBy: session.user.id,
        cloudinaryAssetId: "cloud-id",
        publicId: intent.publicId,
        resourceType: "video",
        deliveryType: "authenticated",
        mimeType: "video/mp4",
        sizeBytes: 3n,
        status: "ready",
        createdAt: now,
        deletedAt: null,
      },
    });
    h.provider.read.mockResolvedValue(
      new Response(new Uint8Array([1, 2, 3]), {
        status: 206,
        headers: { "Content-Range": "bytes 0-2/3", "Content-Length": "3" },
      }),
    );
    const media = await request(h.app)
      .get(path)
      .set("Cookie", session.cookie)
      .set("Range", "bytes=0-2");
    expect(media.status).toBe(206);
    expect(media.headers["cache-control"]).toBe("private, no-store");
    expect(media.headers["content-range"]).toBe("bytes 0-2/3");
    expect(h.provider.read.mock.calls[0][1]).toBe("bytes=0-2");
    expect(
      (await request(h.app).get(path).set("Cookie", session.cookie).set("Range", "bytes=0-2,5-6"))
        .status,
    ).toBe(416);
    const technician = await h.login("technician");
    expect((await request(h.app).get(path).set("Cookie", technician.cookie)).status).toBe(403);
  });
  it("completes only independently verified uploads, keeps failures retryable, and queues invalid files for cleanup", async () => {
    const h = requestMocks(),
      principal = makePrincipal(),
      intent = makeIntent();
    h.repo.getUpload.mockResolvedValue(intent);
    h.provider.verify.mockRejectedValueOnce(new AppError(503, "MEDIA_UNAVAILABLE", "Retry"));
    await expect(h.service.complete(principal, intent.id)).rejects.toMatchObject({ status: 503 });
    expect(h.repo.completeUpload).not.toHaveBeenCalled();
    expect(h.repo.discardUpload).not.toHaveBeenCalled();
    h.provider.verify.mockRejectedValueOnce(new AppError(400, "INVALID_UPLOAD", "Remove file"));
    await expect(h.service.complete(principal, intent.id)).rejects.toMatchObject({ status: 400 });
    expect(h.repo.discardUpload).toHaveBeenCalledWith(principal, intent.id, now);
    h.repo.getUpload.mockResolvedValue({ ...intent, state: "ready" });
    expect(await h.service.complete(principal, intent.id)).toEqual({
      id: intent.id,
      state: "ready",
    });
    expect(h.provider.verify).toHaveBeenCalledTimes(2);
  });
});
