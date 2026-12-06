import { randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import {
  mutationSchemas,
  appointmentQuery,
  mutationHash,
} from "../src/modules/assignments/assignments.validation.js";
import { assignmentFixture, assignmentMocks } from "./assignments.helpers.js";
import { requestHarness } from "./requests.helpers.js";

const origin = "http://localhost:5173";
describe("assignment validation", () => {
  it("normalizes selected service IDs and rejects duplicate, foreign-shape or mass-assigned fields", () => {
    const f = assignmentFixture(),
      schema = mutationSchemas.assign;
    expect(schema.parse(f.input).requestItemIds).toHaveLength(1);
    for (const extra of [
      { requestItemIds: [] },
      { requestItemIds: [f.itemIds[0], f.itemIds[0]] },
      { assignedBy: randomUUID() },
      { status: "active" },
      { requestItemIds: Array.from({ length: 11 }, () => randomUUID()) },
      { expectedRequestVersion: 0 },
    ])
      expect(schema.safeParse({ ...f.input, ...extra }).success).toBe(false);
    const sorted = schema.parse({ ...f.input, requestItemIds: [...f.itemIds].reverse() });
    expect(mutationHash("assign", f.request.id, sorted)).toBe(
      mutationHash("assign", f.request.id, schema.parse({ ...f.input, requestItemIds: f.itemIds })),
    );
  });
  it("validates date-only inspections and inclusive bounded calendar queries", () => {
    const base = {
      operationKey: randomUUID(),
      expectedRequestVersion: 2,
      expectedVersion: 1,
      inspectionDate: "2026-11-10",
    };
    expect(mutationSchemas.schedule.parse(base).inspectionDate).toBe("2026-11-10");
    for (const inspectionDate of ["2026-02-30", "2026-11-10T09:00:00Z", "11/10/2026", ""])
      expect(mutationSchemas.schedule.safeParse({ ...base, inspectionDate }).success).toBe(false);
    expect(
      mutationSchemas.schedule.safeParse({ ...base, startsAt: "2026-11-10T09:00:00Z" }).success,
    ).toBe(false);
    expect(appointmentQuery.safeParse({ from: "2026-11-10", to: "2026-11-10" }).success).toBe(true);
    for (const extra of [
      { to: "2028-01-01" },
      { to: "2026-11-09" },
      { limit: 51 },
      { from: "2026-11-10T00:00:00Z" },
    ])
      expect(
        appointmentQuery.safeParse({ from: "2026-11-10", to: "2026-11-11", ...extra }).success,
      ).toBe(false);
  });
});
describe("assignment routes and role boundaries", () => {
  it.each(["customer", "technician", "admin"] as const)(
    "prevents %s from assigning, reassigning or scheduling services",
    async (role) => {
      const repo = assignmentMocks(),
        h = await requestHarness(repo),
        session = await h.login(role),
        f = assignmentFixture();
      if (role === "technician") h.authRepo.technicians.set(session.user.id, "verified");
      for (const path of [
        `/staff/requests/${f.request.id}/assignments`,
        `/staff/assignments/${f.group.id}/reassign`,
        `/staff/assignments/${f.group.id}/appointments`,
        `/staff/appointments/${f.visit.id}/cancel`,
      ]) {
        expect(
          (
            await request(h.app)
              .post(`/api/v1${path}`)
              .set("Origin", origin)
              .set("Cookie", session.cookie)
              .set("X-CSRF-Token", session.csrf)
              .send(f.input)
          ).status,
        ).toBe(403);
      }
      expect(repo.mutate).not.toHaveBeenCalled();
    },
  );
  it("requires staff CSRF and sends parsed operations with an idempotency hash", async () => {
    const repo = assignmentMocks(),
      h = await requestHarness(repo),
      session = await h.login("staff"),
      f = assignmentFixture();
    repo.mutate.mockResolvedValue({ requestId: f.request.id, replayed: false });
    h.repo.detail.mockResolvedValue({
      request: f.request,
      items: [],
      attachments: [],
      events: [],
      customer: { fullName: "Customer", email: "customer@example.test", phone: null },
    });
    const send = (csrf: string, body: object) =>
      request(h.app)
        .post(`/api/v1/staff/requests/${f.request.id}/assignments`)
        .set("Origin", origin)
        .set("Cookie", session.cookie)
        .set("X-CSRF-Token", csrf)
        .send(body);
    expect((await send("bad", f.input)).status).toBe(403);
    expect(repo.mutate).not.toHaveBeenCalled();
    expect((await send(session.csrf, { ...f.input, assignedBy: session.user.id })).status).toBe(
      400,
    );
    expect((await send(session.csrf, f.input)).status).toBe(200);
    expect(repo.mutate.mock.calls[0][0].user.id).toBe(session.user.id);
    expect(repo.mutate.mock.calls[0][4]).toHaveLength(64);
    expect(
      (await request(h.app).get("/api/v1/staff/technicians").set("Cookie", session.cookie)).status,
    ).toBe(200);
  });
  it("gives verified technicians read-only assigned jobs, limited contact and their scoped counts", async () => {
    const repo = assignmentMocks(),
      h = await requestHarness(repo),
      session = await h.login("technician"),
      f = assignmentFixture();
    expect(
      (await request(h.app).get("/api/v1/technician/jobs").set("Cookie", session.cookie)).status,
    ).toBe(403);
    h.authRepo.technicians.set(session.user.id, "verified");
    h.repo.detail.mockResolvedValue({
      request: f.request,
      items: [],
      attachments: [],
      events: [],
      customer: {
        fullName: "Home Owner",
        email: "private@example.test",
        phone: "+15125550123",
        secondaryPhone: "+15125550124",
      },
    });
    const detail = await request(h.app)
      .get(`/api/v1/technician/jobs/${f.request.id}`)
      .set("Cookie", session.cookie);
    expect(detail.status).toBe(200);
    expect(detail.body.request.customer).toEqual({
      fullName: "Home Owner",
      email: "private@example.test",
      phone: "+15125550123",
      secondaryPhone: "+15125550124",
    });
    const missingContent = await request(h.app)
      .get(`/api/v1/requests/${f.request.id}/attachments/${randomUUID()}/content`)
      .set("Cookie", session.cookie);
    expect(missingContent.status).toBe(404);
    expect(h.repo.attachment.mock.calls[0][0].user.id).toBe(session.user.id);
    expect(h.provider.read).not.toHaveBeenCalled();
    expect(
      (await request(h.app).get("/api/v1/technician/job-summary").set("Cookie", session.cookie))
        .body,
    ).toMatchObject({ total: 1, upcomingVisits: 1 });
    expect(
      (
        await request(h.app)
          .get("/api/v1/technician/jobs?customerId=other")
          .set("Cookie", session.cookie)
      ).status,
    ).toBe(400);
    expect(
      (
        await request(h.app)
          .post(`/api/v1/technician/jobs/${f.request.id}/complete`)
          .set("Origin", origin)
          .set("Cookie", session.cookie)
          .send({})
      ).status,
    ).toBe(403);
    expect(
      (await request(h.app).get("/api/v1/staff/technicians").set("Cookie", session.cookie)).status,
    ).toBe(403);
    h.authRepo.technicians.set(session.user.id, "unverified");
    expect(
      (
        await request(h.app)
          .get(`/api/v1/requests/${f.request.id}/attachments/${randomUUID()}/content`)
          .set("Cookie", session.cookie)
      ).status,
    ).toBe(403);
  });
  it("keeps admin assignment access read-only and customers out of the assignment directory", async () => {
    const repo = assignmentMocks(),
      h = await requestHarness(repo),
      admin = await h.login("admin"),
      customer = await h.login("customer");
    expect(
      (await request(h.app).get("/api/v1/admin/assignments").set("Cookie", admin.cookie)).status,
    ).toBe(200);
    expect(
      (await request(h.app).get("/api/v1/admin/assignments").set("Cookie", customer.cookie)).status,
    ).toBe(403);
    expect(
      (
        await request(h.app)
          .get("/api/v1/customer/appointments?from=2026-11-01&to=2026-12-01")
          .set("Cookie", customer.cookie)
      ).status,
    ).toBe(200);
    expect(repo.appointments.mock.calls[0][0].user.id).toBe(customer.user.id);
  });
});
