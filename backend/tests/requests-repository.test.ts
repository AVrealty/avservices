import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createRequestsRepository } from "../src/modules/requests/requests.repository.js";
import {
  createRequestSchema,
  requestHash,
  requestLimits,
} from "../src/modules/requests/requests.validation.js";
import {
  mediaAssets,
  mediaUploadIntents,
  serviceRequests,
  serviceRequestItems,
  users,
} from "../src/db/schema/index.js";
import { makeInput, makeIntent, makePrincipal, makeRow, now } from "./requests.helpers.js";
import { queryDatabase, tableRow } from "./query-db.helpers.js";
import { deleteAccount } from "../src/modules/admin/account-deletion.repository.js";

function actorSteps(principal = makePrincipal()) {
  return [
    { match: /from "users".*for update/, rows: [tableRow(users, principal.user)] },
    { match: /from "auth_sessions".*for update/, rows: [[principal.sessionId]] },
    { match: /from "auth_identities"/, rows: [[false]] },
  ];
}
describe("production request repository queries", () => {
  it("applies account-owned service search, active groups and oldest-first cursor ordering in SQL", async () => {
    const principal = makePrincipal("customer"),
      cursorId = randomUUID();
    const capture = queryDatabase([{ match: /from "service_requests"/, rows: [] }]);
    await createRequestsRepository(capture.db).list(principal, {
      limit: 20,
      q: "Plumbing",
      group: "active",
      sort: "oldest",
      cursor: { createdAt: now.toISOString(), id: cursorId },
    });
    const query = capture.queries[0];
    expect(query.params).toContain(principal.user.id);
    expect(query.params).toContain("Plumbing");
    expect(query.params).toContain("closed");
    expect(query.text).toContain('"service_requests"."status" <>');
    expect(query.text).toContain('"service_requests"."created_at" >');
    expect(query.text).toContain(
      'order by "service_requests"."created_at" asc, "service_requests"."id" asc',
    );
    expect(query.text).toContain("exists (select 1");
    expect(query.text).toContain("strpos(lower(");
  });

  it("returns customer-wide summary counts and the earliest owned active scheduled visit", async () => {
    const principal = makePrincipal("customer"),
      visitId = randomUUID(),
      requestId = randomUUID();
    const capture = queryDatabase([
      { match: /count\(\*\)/, rows: [[3, 0, 0, 1, 1, 1, 1]] },
      {
        match: /from "service_appointments"/,
        rows: [[visitId, requestId, "2026-11-07", ["Plumbing"]]],
      },
    ]);
    const summary = await createRequestsRepository(capture.db).summary(principal);
    expect(summary).toMatchObject({
      total: 3,
      completed: 1,
      scheduled: 1,
      reviewing: 1,
      nextVisit: { id: visitId, requestId, inspectionDate: "2026-11-07", services: ["Plumbing"] },
    });
    for (const query of capture.queries) expect(query.params).toContain(principal.user.id);
    // A single-table aggregate must not strip identifiers inside the joined EXISTS query.
    expect(capture.queries[0].text).toContain(
      '"service_assignments"."id" = "service_appointments"."assignment_id"',
    );
    expect(capture.queries[0].text).toContain(
      '"service_assignments"."request_id" = "service_requests"."id"',
    );
    expect(capture.queries[0].text).not.toContain('"assignment_id" = "id"');
    expect(capture.queries[1].text).toContain('"service_assignments"."status" =');
    expect(capture.queries[1].params).toContain("active");
    expect(capture.queries[1].params).toContain("scheduled");
    expect(capture.queries[1].text).toContain('"service_requests"."status" <>');
    expect(capture.queries[1].text).toContain("order by");
    expect(capture.pending).toHaveLength(0);
  });
  it("preserves technician assignment history on permanent deletion", async () => {
    const admin = makePrincipal("admin"),
      technician = makePrincipal("technician").user;
    const capture = queryDatabase([
      {
        match: /from "users".*for update/,
        rows: [tableRow(users, admin.user), tableRow(users, technician)],
      },
      { match: /from "auth_sessions".*for update/, rows: [[admin.sessionId]] },
      { match: /from "auth_identities"/, rows: [[false]] },
      { match: /from "service_assignments"/, rows: [[randomUUID()]] },
    ]);
    await expect(
      deleteAccount(capture.db, admin, technician.id, technician.email, now),
    ).rejects.toMatchObject({ code: "ACCOUNT_HAS_DEPENDENCIES" });
    expect(capture.queries.at(-1)?.text).toBe("rollback");
    expect(capture.queries.some((query) => /^delete|update /.test(query.text))).toBe(false);
  });
  it.each(["list", "detail", "summary", "attachment"] as const)(
    "requires current assigned scope in technician %s SQL",
    async (method) => {
      const principal = { ...makePrincipal("technician"), technicianStatus: "verified" as const },
        id = randomUUID();
      const capture = queryDatabase([
        {
          match:
            method === "attachment"
              ? /from "service_request_attachments"/
              : /from "service_requests"/,
          rows: method === "summary" ? [[0, 0, 0, 0]] : [],
        },
      ]);
      const repo = createRequestsRepository(capture.db);
      if (method === "list") await repo.list(principal, { limit: 20 });
      else if (method === "detail") expect(await repo.detail(principal, id)).toBeNull();
      else if (method === "summary") await repo.summary(principal);
      else expect(await repo.attachment(principal, id, randomUUID())).toBeNull();
      const { text, params } = capture.queries[0];
      expect(text).toContain("exists (select 1");
      expect(text).toContain('"technician_profiles"');
      expect(text).toContain('"released_at" is null');
      expect(params).toContain(principal.user.id);
      expect(text).toContain("'verified'");
    },
  );
  it("preserves request history when an admin attempts permanent customer deletion", async () => {
    const admin = makePrincipal("admin"),
      customer = makePrincipal().user;
    const capture = queryDatabase([
      {
        match: /from "users".*for update/,
        rows: [tableRow(users, admin.user), tableRow(users, customer)],
      },
      { match: /from "auth_sessions".*for update/, rows: [[admin.sessionId]] },
      { match: /from "auth_identities"/, rows: [[false]] },
      { match: /from "service_requests"/, rows: [[randomUUID()]] },
    ]);
    await expect(
      deleteAccount(capture.db, admin, customer.id, customer.email, now),
    ).rejects.toMatchObject({ code: "ACCOUNT_HAS_DEPENDENCIES" });
    expect(capture.queries.at(-1)?.text).toBe("rollback");
    expect(capture.queries.some((query) => /^delete|update /.test(query.text))).toBe(false);
  });
  it("scopes customer pagination and category filtering without multiplying request rows", async () => {
    const principal = makePrincipal(),
      capture = queryDatabase([{ match: /from "service_requests"/, rows: [] }]);
    await createRequestsRepository(capture.db).list(principal, {
      limit: 20,
      category: "electrical",
      priority: "high",
      from: "2026-11-01",
      to: "2026-11-03",
    });
    const query = capture.queries[0];
    expect(query.text).toContain('"service_requests"."customer_id" =');
    expect(query.text).toContain("exists (select 1");
    expect(query.text).toContain(
      'order by "service_requests"."created_at" desc, "service_requests"."id" desc',
    );
    expect(query.params).toEqual(
      expect.arrayContaining([principal.user.id, "electrical", "high", 21]),
    );
    expect(capture.pending).toEqual([]);
  });
  it("keeps customer detail and content lookup scoped to the owner before loading any evidence", async () => {
    const principal = makePrincipal(),
      capture = queryDatabase([
        { match: /from "service_requests"/, rows: [] },
        { match: /from "service_request_attachments"/, rows: [] },
      ]);
    const repository = createRequestsRepository(capture.db);
    expect(await repository.detail(principal, randomUUID())).toBeNull();
    expect(await repository.attachment(principal, randomUUID(), randomUUID())).toBeNull();
    for (const query of capture.queries) {
      expect(query.params).toContain(principal.user.id);
      expect(query.text).toContain('"service_requests"."customer_id" =');
    }
  });
  it("returns a matching committed submission before checking already-used uploads", async () => {
    const principal = makePrincipal(),
      input = createRequestSchema.parse(makeInput()),
      hash = requestHash(input),
      row = {
        ...makeRow(principal.user.id),
        submissionKey: input.submissionKey,
        payloadHash: hash,
      };
    const capture = queryDatabase([
      ...actorSteps(principal),
      { match: /from "service_requests"/, rows: [tableRow(serviceRequests, row)] },
    ]);
    expect(
      await createRequestsRepository(capture.db).create(principal, input, hash, [], now),
    ).toMatchObject({ replayed: true, request: { id: row.id } });
    expect(capture.queries.at(-1)?.text).toBe("commit");
    expect(capture.queries.some((query) => /insert|media_upload_intents/.test(query.text))).toBe(
      false,
    );
  });
  it("rolls back a changed payload under a committed submission key", async () => {
    const principal = makePrincipal(),
      capture = queryDatabase([
        ...actorSteps(principal),
        { match: /from "service_requests"/, rows: [tableRow(serviceRequests, makeRow())] },
      ]);
    await expect(
      createRequestsRepository(capture.db).create(
        principal,
        createRequestSchema.parse(makeInput()),
        "b".repeat(64),
        [],
        now,
      ),
    ).rejects.toMatchObject({ code: "SUBMISSION_CONFLICT" });
    expect(capture.queries.at(-1)?.text).toBe("rollback");
  });
  it("rechecks account status and session revocation under a lock before any write", async () => {
    const principal = makePrincipal(),
      input = createRequestSchema.parse(makeInput());
    const suspended = queryDatabase([
      {
        match: /from "users".*for update/,
        rows: [tableRow(users, { ...principal.user, accountStatus: "suspended" })],
      },
    ]);
    await expect(
      createRequestsRepository(suspended.db).create(principal, input, requestHash(input), [], now),
    ).rejects.toMatchObject({ status: 403 });
    const revoked = queryDatabase([
      actorSteps(principal)[0],
      { match: /from "auth_sessions".*for update/, rows: [] },
    ]);
    await expect(
      createRequestsRepository(revoked.db).create(principal, input, requestHash(input), [], now),
    ).rejects.toMatchObject({ status: 401 });
    expect(
      [...suspended.queries, ...revoked.queries].some((query) => query.text.startsWith("insert")),
    ).toBe(false);
  });
  it("rejects inactive categories atomically before inserting the parent or any child", async () => {
    const principal = makePrincipal(),
      capture = queryDatabase([
        ...actorSteps(principal),
        { match: /from "service_requests"/ },
        { match: /from "service_categories".*for share/ },
      ]);
    await expect(
      createRequestsRepository(capture.db).create(
        principal,
        createRequestSchema.parse(makeInput()),
        "a".repeat(64),
        [],
        now,
      ),
    ).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(capture.queries.at(-1)?.text).toBe("rollback");
    expect(capture.queries.some((query) => query.text.startsWith("insert"))).toBe(false);
  });
  it.each(["foreign_owner", "wrong_draft", "expired", "used"])(
    "rejects %s upload intents inside the submission transaction",
    async (scenario) => {
      const principal = makePrincipal(),
        intent = {
          ...makeIntent(),
          uploadedBy: principal.user.id,
          state: "ready",
          mediaAssetId: randomUUID(),
        };
      const input = createRequestSchema.parse({
        ...makeInput(),
        categoryIds: ["electrical"],
        attachments: [{ uploadIntentId: intent.id }],
      });
      intent.draftKey = input.submissionKey;
      if (scenario === "foreign_owner") intent.uploadedBy = randomUUID();
      if (scenario === "wrong_draft") intent.draftKey = randomUUID();
      if (scenario === "expired") intent.expiresAt = now;
      if (scenario === "used") intent.state = "attached";
      const capture = queryDatabase([
        ...actorSteps(principal),
        { match: /from "service_requests"/ },
        {
          match: /from "service_categories".*for share/,
          rows: [["electrical", "Electrical", true, 0, now.toISOString(), now.toISOString()]],
        },
        {
          match: /from "media_upload_intents".*for update/,
          rows: [tableRow(mediaUploadIntents, intent)],
        },
      ]);
      await expect(
        createRequestsRepository(capture.db).create(principal, input, requestHash(input), [], now),
      ).rejects.toMatchObject({ code: "UPLOAD_UNAVAILABLE" });
      expect(capture.queries.at(-1)?.text).toBe("rollback");
    },
  );
  it("validates actual persisted file size again when attaching verified media", async () => {
    const principal = makePrincipal(),
      intent = {
        ...makeIntent(),
        uploadedBy: principal.user.id,
        resourceType: "image",
        state: "ready",
        mediaAssetId: randomUUID(),
        declaredMimeType: "image/png",
        declaredSizeBytes: requestLimits.imageBytes + 1,
      };
    const input = createRequestSchema.parse({
      ...makeInput(),
      categoryIds: ["electrical"],
      attachments: [{ uploadIntentId: intent.id }],
    });
    intent.draftKey = input.submissionKey;
    const asset = {
      id: intent.mediaAssetId,
      uploadedBy: principal.user.id,
      cloudinaryAssetId: "cloud-id",
      publicId: intent.publicId,
      resourceType: "image",
      deliveryType: "authenticated",
      mimeType: "image/png",
      sizeBytes: BigInt(intent.declaredSizeBytes),
      status: "ready",
      createdAt: now,
      deletedAt: null,
    };
    const capture = queryDatabase([
      ...actorSteps(principal),
      { match: /from "service_requests"/ },
      {
        match: /from "service_categories"/,
        rows: [["electrical", "Electrical", true, 0, now.toISOString(), now.toISOString()]],
      },
      { match: /from "media_upload_intents"/, rows: [tableRow(mediaUploadIntents, intent)] },
      { match: /from "media_assets"/, rows: [tableRow(mediaAssets, asset)] },
    ]);
    await expect(
      createRequestsRepository(capture.db).create(principal, input, requestHash(input), [], now),
    ).rejects.toMatchObject({ code: "INVALID_ATTACHMENTS" });
    expect(capture.queries.at(-1)?.text).toBe("rollback");
  });
  it("locks the request and rejects stale staff review without appending another event", async () => {
    const principal = makePrincipal("staff"),
      row = { ...makeRow(), version: 2, status: "under_review" };
    const capture = queryDatabase([
      ...actorSteps(principal),
      { match: /from "service_requests".*for update/, rows: [tableRow(serviceRequests, row)] },
    ]);
    await expect(
      createRequestsRepository(capture.db).review(principal, row.id, 1, "low", now),
    ).rejects.toMatchObject({ code: "REQUEST_CHANGED" });
    expect(capture.queries.some((query) => query.text.startsWith("insert"))).toBe(false);
  });
  it("never selects attached evidence for stale-upload cleanup", async () => {
    const capture = queryDatabase([{ match: /from "media_upload_intents".*not exists/ }]);
    await createRequestsRepository(capture.db).cleanupCandidates(now);
    expect(capture.queries[0].params).toContain("attached");
    expect(capture.queries[0].text).toContain('"service_request_attachments"."media_asset_id"');
  });
  it.each([false, true])(
    "commits all request children together and rolls back on outbox failure=%s",
    async (failOutbox) => {
      const principal = makePrincipal(),
        input = createRequestSchema.parse(makeInput()),
        row = makeRow(principal.user.id);
      input.categoryIds = [input.categoryIds[0]];
      const item = {
        categoryId: input.categoryIds[0],
        clientItemKey: randomUUID(),
        description: null,
        id: randomUUID(),
        requestId: row.id,
        position: 0,
        createdAt: now,
        updatedAt: now,
      };
      const capture = queryDatabase([
        ...actorSteps(principal),
        { match: /from "service_requests"/ },
        {
          match: /from "service_categories"/,
          rows: [
            [
              input.categoryIds[0],
              "Appliance Repair",
              true,
              0,
              now.toISOString(),
              now.toISOString(),
            ],
          ],
        },
        { match: /insert into "service_requests"/, rows: [tableRow(serviceRequests, row)] },
        {
          match: /insert into "service_request_items"/,
          rows: [tableRow(serviceRequestItems, item)],
        },
        { match: /insert into "service_request_events"/ },
        {
          match: /select "email" from "users"/,
          rows: [["staff-one@example.test"], ["staff-two@example.test"]],
        },
        {
          match: /insert into "notification_outbox"/,
          ...(failOutbox ? { error: new Error("Storage unavailable") } : {}),
        },
        ...(!failOutbox ? [{ match: /select "id" from "users"/, rows: [] }] : []),
      ]);
      const create = createRequestsRepository(capture.db).create(
        principal,
        input,
        requestHash(input),
        ["operations@example.test"],
        now,
      );
      if (failOutbox) await expect(create).rejects.toThrow();
      else expect(await create).toMatchObject({ replayed: false, request: { id: row.id } });
      expect(capture.queries.at(-1)?.text).toBe(failOutbox ? "rollback" : "commit");
      expect(
        capture.queries.find((query) => query.text.startsWith('insert into "service_requests"'))!
          .params,
      ).toContain(input.description);
      expect(
        capture.queries.find((query) =>
          query.text.startsWith('insert into "service_request_items"'),
        )!.params,
      ).not.toContain(input.description);
      const outbox = capture.queries.find((query) =>
        /insert into "notification_outbox"/.test(query.text),
      )!;
      expect(outbox.params).toEqual(
        expect.arrayContaining([
          "staff-one@example.test",
          "staff-two@example.test",
          "sms",
          "email",
        ]),
      );
      expect(outbox.params).toEqual(
        expect.arrayContaining([
          principal.user.email,
          "operations@example.test",
          "customer_receipt",
          "staff_new_request",
        ]),
      );
    },
  );
});
