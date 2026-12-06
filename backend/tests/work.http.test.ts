import { randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { requestHarness, now, makePrincipal, makeIntent } from "./requests.helpers.js";
import type { WorkRepository } from "../src/modules/work/work.repository.js";
import { createRequestUploadsRepository } from "../src/modules/requests/request-uploads.repository.js";
import { queryDatabase, tableRow } from "./query-db.helpers.js";
import { mediaUploadIntents } from "../src/db/schema/index.js";
import { WorkService } from "../src/modules/work/work.service.js";
import { requestMocks } from "./requests.helpers.js";

function workMocks() {
  return {
    detail: vi.fn<WorkRepository["detail"]>().mockResolvedValue(null),
    mutate: vi.fn<WorkRepository["mutate"]>(),
    reviews: vi.fn<WorkRepository["reviews"]>(),
    estimates: vi.fn<WorkRepository["estimates"]>(),
    attachment: vi.fn<WorkRepository["attachment"]>().mockResolvedValue(null),
    messages: vi.fn<WorkRepository["messages"]>(),
    sendMessage: vi.fn<WorkRepository["sendMessage"]>(),
  } satisfies WorkRepository;
}
describe("service-work HTTP boundary", () => {
  it("requires a session and CSRF for workflow writes", async () => {
    const repo = workMocks(),
      h = await requestHarness(undefined, { work: repo }),
      id = randomUUID();
    expect((await request(h.app).get(`/api/v1/service-work/requests/${id}`)).status).toBe(401);
    const staff = await h.login("staff");
    expect(
      (
        await request(h.app)
          .post(`/api/v1/service-work/requests/${id}/actions`)
          .set("Cookie", staff.cookie)
          .set("Origin", "http://localhost:5173")
          .send({})
      ).status,
    ).toBe(403);
    expect(repo.mutate).not.toHaveBeenCalled();
  });
  it.each(["admin", "customer"] as const)(
    "rejects %s report-review writes before invoking the repository",
    async (role) => {
      const repo = workMocks(),
        h = await requestHarness(undefined, { work: repo }),
        login = await h.login(role);
      const result = await request(h.app)
        .post(`/api/v1/service-work/requests/${randomUUID()}/actions`)
        .set("Cookie", login.cookie)
        .set("Origin", "http://localhost:5173")
        .set("X-CSRF-Token", login.csrf)
        .send({
          action: "report_review",
          operationKey: randomUUID(),
          expectedRequestVersion: 1,
          id: randomUUID(),
          expectedVersion: 1,
          decision: "accept",
          note: "",
        });
      expect(result.status).toBe(403);
      expect(repo.mutate).not.toHaveBeenCalled();
    },
  );
  it("accepts a bounded detailed report larger than the auth JSON limit and validates all fields", async () => {
    const repo = workMocks(),
      h = await requestHarness(undefined, { work: repo }),
      login = await h.login("technician");
    h.authRepo.technicians.set(login.user.id, "verified");
    repo.mutate.mockRejectedValue(new Error("Test database unavailable"));
    const result = await request(h.app)
      .post(`/api/v1/service-work/requests/${randomUUID()}/actions`)
      .set("Cookie", login.cookie)
      .set("Origin", "http://localhost:5173")
      .set("X-CSRF-Token", login.csrf)
      .send({
        action: "report_save",
        operationKey: randomUUID(),
        expectedRequestVersion: 1,
        assignmentId: randomUUID(),
        appointmentId: randomUUID(),
        kind: "inspection",
        actualDate: "2026-11-03",
        outcome: "completed",
        findings: "\u4e00".repeat(4000),
        recommendations: "\u4e00".repeat(4000),
        parts: "\u4e00".repeat(2000),
        uploadIntentIds: [],
        submit: true,
      });
    expect(result.status).toBe(503);
    expect(repo.mutate).toHaveBeenCalledOnce();
  });
  it("protects notification reads and writes with ownership supplied by the session", async () => {
    const notices = {
      list: vi.fn().mockResolvedValue({ notifications: [], unread: 0 }),
      read: vi.fn(),
      readAll: vi.fn(),
    };
    const h = await requestHarness(undefined, { notifications: notices }),
      login = await h.login("customer");
    expect((await request(h.app).get("/api/v1/notifications")).status).toBe(401);
    const result = await request(h.app).get("/api/v1/notifications").set("Cookie", login.cookie);
    expect(result.status).toBe(200);
    expect(notices.list.mock.calls[0][0].user.id).toBe(login.user.id);
    const path = `/api/v1/notifications/${randomUUID()}/read`;
    expect(
      (
        await request(h.app)
          .post(path)
          .set("Origin", "http://localhost:5173")
          .set("Cookie", login.cookie)
          .send({})
      ).status,
    ).toBe(403);
    expect(notices.read).not.toHaveBeenCalled();
    expect(
      (
        await request(h.app)
          .post(path)
          .set("Origin", "http://localhost:5173")
          .set("Cookie", login.cookie)
          .set("X-CSRF-Token", login.csrf)
          .send({})
      ).status,
    ).toBe(200);
  });
});

describe("report media ownership and retention", () => {
  it("does not allow intake intents to be completed as report uploads", async () => {
    const principal = makePrincipal("technician"),
      intent = { ...makeIntent(), uploadedBy: principal.user.id };
    const q = queryDatabase([
      { match: /from "media_upload_intents"/, rows: [tableRow(mediaUploadIntents, intent)] },
    ]);
    await expect(
      createRequestUploadsRepository(q.db, "report").getUpload(principal, intent.id, now),
    ).rejects.toMatchObject({ status: 404 });
  });
  it("requires the technician's own active draft before issuing report media", async () => {
    const principal = makePrincipal("technician");
    principal.technicianStatus = "verified";
    const q = queryDatabase([{ match: /from "service_reports"/ }]);
    await expect(
      createRequestUploadsRepository(q.db, "report").issueUpload(
        principal,
        {
          draftKey: randomUUID(),
          clientFileKey: randomUUID(),
          filename: "work.png",
          mimeType: "image/png",
          sizeBytes: 100,
        },
        now,
      ),
    ).rejects.toMatchObject({ status: 404 });
    expect(q.queries[1].params).toContain(principal.user.id);
    expect(q.queries[1].text).toContain('"status" =');
    expect(q.queries[1].text).toContain("'verified'");
  });
  it("excludes report evidence from cleanup selection and from completed deletions", async () => {
    const intent = {
      ...makeIntent(),
      purpose: "report",
      mediaAssetId: randomUUID(),
      state: "pending_cleanup" as const,
    };
    const q = queryDatabase([
      { match: /from "media_upload_intents"/ },
      {
        match: /from "media_upload_intents".*for update/,
        rows: [tableRow(mediaUploadIntents, intent)],
      },
      { match: /from "service_request_attachments"/ },
      { match: /from "service_report_attachments"/, rows: [[randomUUID()]] },
    ]);
    const repo = createRequestUploadsRepository(q.db);
    await repo.cleanupCandidates(now);
    await repo.finishCleanup(intent.id, now, true);
    expect(q.queries[0].text).toContain('not exists (select 1 from "service_report_attachments"');
    expect(q.queries.some((row) => /update "media_assets"/.test(row.text))).toBe(false);
    expect(q.pending).toHaveLength(0);
  });
  it("rejects unauthorized report evidence and invalid range headers before provider access", async () => {
    const repo = workMocks(),
      mocks = requestMocks(),
      service = new WorkService(repo, mocks.service, mocks.repo, mocks.provider, () => now),
      principal = makePrincipal("staff");
    await expect(
      service.content(principal, randomUUID(), randomUUID(), "bytes=1-2,4-5"),
    ).rejects.toMatchObject({ status: 416 });
    expect(repo.attachment).not.toHaveBeenCalled();
    await expect(service.content(principal, randomUUID(), randomUUID())).rejects.toMatchObject({
      status: 404,
    });
    expect(mocks.provider.read).not.toHaveBeenCalled();
  });
});
