import { randomUUID } from "node:crypto";
import request from "supertest";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { AuthService } from "../src/modules/auth/auth.service.js";
import { createPasswordService } from "../src/modules/auth/password.service.js";
import type { PasswordService, Role, User } from "../src/modules/auth/auth.types.js";
import { ProfileService } from "../src/modules/users/profile.service.js";
import { AccountsService } from "../src/modules/admin/accounts.service.js";
import { avatarUrl } from "../src/services/media/cloudinary.service.js";
import { MAX_AVATAR_BYTES, type ImageService } from "../src/services/media/media.types.js";
import { MemoryRepository, testConfig } from "./helpers.js";
import { MemoryProfileRepository, MemoryAccountsRepository } from "./profile.helpers.js";

let passwords: PasswordService, passwordHash: string;
const secret = "ProfilePass123",
  origin = "http://localhost:5173";
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jfoQAAAAASUVORK5CYII=",
  "base64",
);
beforeAll(async () => {
  passwords = await createPasswordService();
  passwordHash = await passwords.hash(secret);
});
async function harness() {
  const repo = new MemoryRepository(),
    profiles = new MemoryProfileRepository(repo);
  const images = {
    configured: true,
    url: (id: string) => avatarUrl("test-cloud", id),
    destroy: vi.fn(async () => {}),
    upload: vi.fn(async (userId: string) => ({
      publicId: `av-services/avatars/${userId}/${randomUUID()}`,
      cloudinaryAssetId: randomUUID(),
      mimeType: "image/png",
      sizeBytes: BigInt(png.length),
    })),
  } satisfies ImageService;
  const auth = new AuthService(
    repo,
    passwords,
    { sendVerification: vi.fn(), sendPasswordReset: vi.fn(), sendStaffCredentials: vi.fn() },
    testConfig().CSRF_SECRET,
  );
  const service = new ProfileService(profiles, images);
  const app = createApp(testConfig(), auth, null, undefined, {
    profiles: service,
    accounts: new AccountsService(new MemoryAccountsRepository(profiles), images, (assets) =>
      service.cleanupAssets(assets),
    ),
  });
  async function user(role: Role, signIn = true) {
    const now = new Date(),
      id = randomUUID();
    const record: User = {
      id,
      fullName: `${role} Member`,
      email: `${id}@example.test`,
      phone: null,
      secondaryPhone: null,
      avatarAssetId: null,
      role,
      accountStatus: "active",
      emailVerifiedAt: role === "staff" ? null : now,
      createdBy: null,
      lastLoginAt: null,
      createdAt: now,
      updatedAt: now,
    };
    repo.users.set(id, record);
    repo.identities.set(id, { provider: "password", passwordHash });
    if (role === "technician") repo.technicians.set(id, "unverified");
    if (!signIn) return { record, cookie: "", csrf: "" };
    const result = await request(app)
      .post("/api/v1/auth/login")
      .set("Origin", origin)
      .send({ email: record.email, password: secret });
    return {
      record,
      cookie: (result.headers["set-cookie"] as unknown as string[])[0].split(";")[0],
      csrf: result.body.csrfToken,
    };
  }
  type Session = Awaited<ReturnType<typeof user>>;
  const post = (path: string, body: object, session: Session) =>
    request(app)
      .post(`/api/v1${path}`)
      .set("Origin", origin)
      .set("Cookie", session.cookie)
      .set("X-CSRF-Token", session.csrf)
      .send(body);
  const get = (path: string, session: Session) =>
    request(app).get(`/api/v1${path}`).set("Cookie", session.cookie);
  const upload = (session: Session, bytes = png, type = "image/png") =>
    request(app)
      .post("/api/v1/profile/avatar")
      .set("Origin", origin)
      .set("Cookie", session.cookie)
      .set("X-CSRF-Token", session.csrf)
      .set("Content-Type", type)
      .send(bytes);
  return { repo, profiles, images, auth, service, app, user, post, get, upload };
}
describe("self profile updates", () => {
  it.each(["customer", "technician", "staff", "admin"] as const)(
    "lets %s update their own name and phone without changing privileges",
    async (role) => {
      const h = await harness(),
        session = await h.user(role),
        other = await h.user("customer");
      const result = await h.post(
        "/profile",
        { fullName: " Updated Name ", phone: "+1 512 555 0123", secondaryPhone: "+1 512 555 0199" },
        session,
      );
      expect(result.status).toBe(200);
      expect(result.body.user).toMatchObject({
        fullName: "Updated Name",
        phone: "+15125550123",
        secondaryPhone: "+15125550199",
        role,
        email: session.record.email,
      });
      expect(other.record.fullName).toBe("customer Member");
      expect((await h.get("/auth/me", session)).body.user.fullName).toBe("Updated Name");
      expect(
        (await h.post("/profile", { fullName: "Name", phone: null }, session)).body.user.phone,
      ).toBeNull();
    },
  );
  it("rejects mass assignment, malformed phones, CSRF failure, and guests", async () => {
    const h = await harness(),
      user = await h.user("customer");
    for (const extra of [
      { role: "admin" },
      { email: "other@example.test" },
      { avatarAssetId: randomUUID() },
      { userId: randomUUID() },
    ])
      expect(
        (await h.post("/profile", { fullName: "Changed", phone: null, ...extra }, user)).status,
      ).toBe(400);
    expect((await h.post("/profile", { fullName: "Changed", phone: "123" }, user)).status).toBe(
      400,
    );
    expect(
      (
        await request(h.app)
          .post("/api/v1/profile")
          .set("Origin", origin)
          .set("Cookie", user.cookie)
          .send({ fullName: "Changed", phone: null })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(h.app)
          .post("/api/v1/profile")
          .set("Origin", origin)
          .send({ fullName: "Changed", phone: null })
      ).status,
    ).toBe(401);
    expect(user.record.fullName).toBe("customer Member");
  });
  it("blocks restricted staff, revoked sessions, and suspended accounts", async () => {
    const h = await harness(),
      user = await h.user("staff");
    h.repo.onboarding.set(user.record.id, {
      expiresAt: new Date(Date.now() + 60_000),
      updatedAt: new Date(),
    });
    expect(
      (await h.post("/profile", { fullName: "Changed", phone: null }, user)).body.error.code,
    ).toBe("PASSWORD_CHANGE_REQUIRED");
    h.repo.onboarding.delete(user.record.id);
    user.record.accountStatus = "suspended";
    expect((await h.upload(user)).status).toBe(403);
    expect(h.images.upload).not.toHaveBeenCalled();
    user.record.accountStatus = "active";
    for (const session of h.repo.sessions.values()) session.revoked = true;
    expect((await h.post("/profile", { fullName: "Changed", phone: null }, user)).status).toBe(401);
  });
  it("persists only image metadata and replaces/removes the profile picture", async () => {
    const h = await harness(),
      user = await h.user("customer");
    const first = await h.upload(user);
    expect(first.status).toBe(200);
    expect(first.body.user.avatarUrl).toContain("res.cloudinary.com/test-cloud/image/upload");
    const asset = [...h.profiles.assets.values()][0];
    expect(asset.sizeBytes).toBe(BigInt(png.length));
    expect(Object.keys(asset)).not.toContain("buffer");
    expect((await h.get("/auth/me", user)).body.user.avatarUrl).toBe(first.body.user.avatarUrl);
    expect((await h.upload(user)).status).toBe(200);
    expect(asset.status).toBe("deleted");
    const removed = await h.post("/profile/avatar/remove", {}, user);
    expect(removed.status).toBe(200);
    expect(removed.body.user.avatarUrl).toBeNull();
    expect(h.images.destroy).toHaveBeenCalledTimes(2);
  });
  it("rejects spoofed content, empty and oversized pictures before provider upload", async () => {
    const h = await harness(),
      user = await h.user("customer");
    expect((await h.upload(user, Buffer.from("<svg></svg>"))).status).toBe(400);
    expect((await h.upload(user, png, "image/jpeg")).status).toBe(400);
    expect((await h.upload(user, Buffer.alloc(0))).status).toBe(400);
    expect((await h.upload(user, Buffer.alloc(MAX_AVATAR_BYTES + 1))).status).toBe(413);
    expect(h.images.upload).not.toHaveBeenCalled();
  });
  it("keeps the previous picture on provider failure and cleans up an unattached upload", async () => {
    const h = await harness(),
      user = await h.user("customer");
    await h.upload(user);
    const previous = user.record.avatarAssetId;
    h.images.upload.mockRejectedValueOnce(new Error("provider unavailable"));
    expect((await h.upload(user)).status).toBe(503);
    expect(user.record.avatarAssetId).toBe(previous);
    h.profiles.failAttach = true;
    expect((await h.upload(user)).status).toBe(503);
    expect(user.record.avatarAssetId).toBe(previous);
    expect(h.images.destroy).toHaveBeenCalledOnce();
  });
  it("rechecks session validity after upload and retains failed cleanup for retry", async () => {
    const h = await harness(),
      user = await h.user("customer");
    await h.upload(user);
    const original = h.images.upload.getMockImplementation()!;
    h.images.upload.mockImplementationOnce(async (id) => {
      for (const s of h.repo.sessions.values()) s.revoked = true;
      return original(id);
    });
    expect((await h.upload(user)).status).toBe(401);
    expect(h.images.destroy).toHaveBeenCalledOnce();
    const fresh = await h.user("staff");
    await h.upload(fresh);
    const asset = h.profiles.assets.get(fresh.record.avatarAssetId!)!;
    h.images.destroy.mockRejectedValueOnce(new Error("cleanup unavailable"));
    expect((await h.post("/profile/avatar/remove", {}, fresh)).status).toBe(200);
    expect(asset.status).toBe("pending_deletion");
    await h.service.cleanupPending();
    expect(asset.status).toBe("deleted");
  });
});
describe("admin overview and account visibility", () => {
  it("returns real role/status counts and safe filtered account details", async () => {
    const h = await harness(),
      admin = await h.user("admin"),
      staff = await h.user("staff"),
      technician = await h.user("technician"),
      customer = await h.user("customer");
    customer.record.accountStatus = "suspended";
    expect((await h.get("/admin/overview", admin)).body).toEqual({
      staff: 1,
      total: 4,
      active: 3,
      suspended: 1,
    });
    const filtered = await h.get("/admin/accounts?role=staff&status=active&page=1", admin);
    expect(filtered.body.accounts).toHaveLength(1);
    expect(filtered.body.accounts[0].id).toBe(staff.record.id);
    for (const subject of [staff, technician, customer]) {
      const details = await h.get(`/admin/accounts/${subject.record.id}`, admin);
      expect(details.status).toBe(200);
      expect(details.body.account.email).toBe(subject.record.email);
      expect(JSON.stringify(details.body)).not.toMatch(/passwordHash|tokenHash|providerSubject/);
    }
    expect((await h.get("/admin/accounts?page=0", admin)).status).toBe(400);
    expect((await h.get(`/admin/accounts/${randomUUID()}`, admin)).status).toBe(404);
  });
  it.each(["staff", "technician", "customer"] as const)(
    "never exposes administrative account information to %s",
    async (role) => {
      const h = await harness(),
        viewer = await h.user(role),
        other = await h.user("customer");
      for (const path of [
        "/admin/overview",
        "/admin/accounts",
        `/admin/accounts/${other.record.id}`,
      ])
        expect((await h.get(path, viewer)).status).toBe(403);
    },
  );
  it("bounds pagination without inventing totals from the current page", async () => {
    const h = await harness(),
      admin = await h.user("admin");
    for (let index = 0; index < 22; index++) await h.user("staff", false);
    const first = await h.get("/admin/accounts?role=staff", admin),
      second = await h.get("/admin/accounts?role=staff&page=2", admin);
    expect(first.body.accounts).toHaveLength(20);
    expect(first.body.hasMore).toBe(true);
    expect(second.body.accounts).toHaveLength(2);
    expect(second.body.hasMore).toBe(false);
    expect(
      new Set([...first.body.accounts, ...second.body.accounts].map((a: { id: string }) => a.id))
        .size,
    ).toBe(22);
    expect((await h.get("/admin/overview", admin)).body.staff).toBe(22);
  });
});

describe("admin account deletion", () => {
  it.each(["staff", "technician", "customer", "admin"] as const)(
    "permanently deletes a %s account and invalidates existing sign-in",
    async (role) => {
      const h = await harness(),
        admin = await h.user("admin"),
        target = await h.user(role);
      const child = await h.user("staff", false);
      child.record.createdBy = target.record.id;
      await h.upload(target);
      const asset = h.profiles.assets.get(target.record.avatarAssetId!)!;
      // Include both kinds of token history, not just the live session.
      for (const tokens of [h.repo.tokens, h.repo.resetTokens])
        tokens.push({
          userId: target.record.id,
          hash: "a".repeat(64),
          now: new Date(),
          expiresAt: new Date(Date.now() + 600_000),
          consumedAt: null,
          revokedAt: null,
        });
      const result = await h.post(
        `/admin/accounts/${target.record.id}/delete`,
        {
          confirmationEmail: target.record.email.toUpperCase(),
        },
        admin,
      );
      expect(result.status).toBe(200);
      expect(h.repo.users.has(target.record.id)).toBe(false);
      expect(h.repo.identities.has(target.record.id)).toBe(false);
      expect(h.repo.technicians.has(target.record.id)).toBe(false);
      expect([...h.repo.sessions.values()].some((s) => s.userId === target.record.id)).toBe(false);
      expect(
        [...h.repo.tokens, ...h.repo.resetTokens].some((t) => t.userId === target.record.id),
      ).toBe(false);
      expect(child.record.createdBy).toBeNull();
      expect(h.repo.users.has(child.record.id)).toBe(true);
      expect((await h.get("/auth/me", target)).status).toBe(401);
      expect((await h.get(`/admin/accounts/${target.record.id}`, admin)).status).toBe(404);
      expect((await h.get("/admin/overview", admin)).body.total).toBe(2);
      await vi.waitFor(() => expect(asset.status).toBe("deleted"));
      expect(asset.uploadedBy).toBeNull();
      expect(h.images.destroy).toHaveBeenCalledWith(asset.publicId);
    },
  );
  it("requires admin access, CSRF, a valid ID and matching email; blocks self deletion", async () => {
    const h = await harness(),
      admin = await h.user("admin"),
      target = await h.user("customer");
    const path = `/admin/accounts/${target.record.id}/delete`;
    for (const role of ["staff", "technician", "customer"] as const) {
      const viewer = await h.user(role);
      expect((await h.post(path, { confirmationEmail: target.record.email }, viewer)).status).toBe(
        403,
      );
    }
    expect(
      (
        await request(h.app)
          .post(`/api/v1${path}`)
          .set("Origin", origin)
          .send({ confirmationEmail: target.record.email })
      ).status,
    ).toBe(401);
    expect(
      (await h.post(path, { confirmationEmail: target.record.email }, { ...admin, csrf: "bad" }))
        .status,
    ).toBe(403);
    expect(
      (await h.post(path, { confirmationEmail: "wrong@example.test" }, admin)).body.error.code,
    ).toBe("CONFIRMATION_MISMATCH");
    expect(
      (await h.post(path, { confirmationEmail: target.record.email, force: true }, admin)).status,
    ).toBe(400);
    expect(
      (
        await h.post(
          "/admin/accounts/bad-id/delete",
          { confirmationEmail: target.record.email },
          admin,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await h.post(
          `/admin/accounts/${randomUUID()}/delete`,
          { confirmationEmail: target.record.email },
          admin,
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await h.post(
          `/admin/accounts/${admin.record.id}/delete`,
          { confirmationEmail: admin.record.email },
          admin,
        )
      ).body.error.code,
    ).toBe("SELF_DELETION_FORBIDDEN");
    expect(h.repo.users.size).toBe(5);
    expect(h.images.destroy).not.toHaveBeenCalled();
  });
  it("retains orphan media metadata when provider deletion fails and retries it later", async () => {
    const h = await harness(),
      admin = await h.user("admin"),
      target = await h.user("technician");
    await h.upload(target);
    const asset = h.profiles.assets.get(target.record.avatarAssetId!)!;
    h.images.destroy.mockRejectedValueOnce(new Error("Provider unavailable"));
    const result = await h.post(
      `/admin/accounts/${target.record.id}/delete`,
      { confirmationEmail: target.record.email },
      admin,
    );
    expect(result.status).toBe(200);
    expect(h.repo.users.has(target.record.id)).toBe(false);
    expect(asset.status).toBe("pending_deletion");
    expect(asset.uploadedBy).toBeNull();
    await h.service.cleanupPending();
    expect(asset.status).toBe("deleted");
  });
  it("blocks unexpected shared media without deleting the account or its sessions", async () => {
    const h = await harness(),
      admin = await h.user("admin"),
      target = await h.user("customer");
    await h.upload(target);
    admin.record.avatarAssetId = target.record.avatarAssetId;
    const result = await h.post(
      `/admin/accounts/${target.record.id}/delete`,
      { confirmationEmail: target.record.email },
      admin,
    );
    expect(result.body.error.code).toBe("ACCOUNT_HAS_DEPENDENCIES");
    expect(h.repo.users.has(target.record.id)).toBe(true);
    expect((await h.get("/auth/me", target)).status).toBe(200);
    expect(h.images.destroy).not.toHaveBeenCalled();
  });
  it("rejects admins with revoked sessions or unfinished password setup", async () => {
    const h = await harness(),
      admin = await h.user("admin"),
      target = await h.user("customer");
    h.repo.onboarding.set(admin.record.id, {
      expiresAt: new Date(Date.now() + 60_000),
      updatedAt: new Date(),
    });
    const path = `/admin/accounts/${target.record.id}/delete`,
      body = { confirmationEmail: target.record.email };
    expect((await h.post(path, body, admin)).status).toBe(403);
    h.repo.onboarding.delete(admin.record.id);
    for (const session of h.repo.sessions.values())
      if (session.userId === admin.record.id) session.revoked = true;
    expect((await h.post(path, body, admin)).status).toBe(401);
    expect(h.repo.users.has(target.record.id)).toBe(true);
  });
});

describe("admin account access changes", () => {
  it.each(["suspended", "deactivated"] as const)(
    "revokes sign-in for %s accounts and restores without reviving sessions",
    async (status) => {
      const h = await harness(),
        admin = await h.user("admin"),
        target = await h.user("technician");
      const now = new Date();
      for (const tokens of [h.repo.tokens, h.repo.resetTokens])
        tokens.push({
          userId: target.record.id,
          hash: "c".repeat(64),
          now,
          expiresAt: new Date(now.getTime() + 600_000),
          consumedAt: null,
          revokedAt: null,
        });
      const path = `/admin/accounts/${target.record.id}/status`;
      const changed = await h.post(path, { status, confirmationEmail: target.record.email }, admin);
      expect(changed.status).toBe(200);
      expect(changed.body.account.accountStatus).toBe(status);
      expect(h.repo.users.has(target.record.id)).toBe(true);
      expect(h.repo.technicians.get(target.record.id)).toBe("unverified");
      expect(h.repo.identities.has(target.record.id)).toBe(true);
      expect([...h.repo.tokens, ...h.repo.resetTokens].every((t) => t.revokedAt)).toBe(true);
      expect((await h.get("/auth/me", target)).status).toBe(401);
      expect(
        (
          await request(h.app)
            .post("/api/v1/auth/login")
            .set("Origin", origin)
            .send({ email: target.record.email, password: secret })
        ).status,
      ).toBe(403);
      const restored = await h.post(
        path,
        { status: "active", confirmationEmail: target.record.email },
        admin,
      );
      expect(restored.status).toBe(200);
      expect(restored.body.account.accountStatus).toBe("active");
      expect((await h.get("/auth/me", target)).status).toBe(401);
      expect(
        (
          await request(h.app)
            .post("/api/v1/auth/login")
            .set("Origin", origin)
            .send({ email: target.record.email, password: secret })
        ).status,
      ).toBe(200);
      expect(h.images.destroy).not.toHaveBeenCalled();
    },
  );
  it("defaults to active accounts, revealing inactive records only with explicit filters", async () => {
    const h = await harness(),
      admin = await h.user("admin"),
      suspended = await h.user("staff", false),
      deactivated = await h.user("customer", false);
    suspended.record.accountStatus = "suspended";
    deactivated.record.accountStatus = "deactivated";
    expect(
      (await h.get("/admin/accounts", admin)).body.accounts.map((a: { id: string }) => a.id),
    ).toEqual([admin.record.id]);
    expect((await h.get("/admin/accounts?includeInactive=true", admin)).body.accounts).toHaveLength(
      3,
    );
    expect((await h.get("/admin/accounts?status=suspended", admin)).body.accounts[0].id).toBe(
      suspended.record.id,
    );
    expect((await h.get("/admin/accounts?status=deactivated", admin)).body.accounts[0].id).toBe(
      deactivated.record.id,
    );
    expect(
      (await h.get("/admin/accounts?includeInactive=false", admin)).body.accounts,
    ).toHaveLength(1);
    expect((await h.get("/admin/accounts?includeInactive=invalid", admin)).status).toBe(400);
  });
  it("enforces admin, CSRF, confirmation, status validation, and self-protection", async () => {
    const h = await harness(),
      admin = await h.user("admin"),
      target = await h.user("customer");
    const path = `/admin/accounts/${target.record.id}/status`,
      body = { status: "suspended", confirmationEmail: target.record.email };
    for (const role of ["staff", "technician", "customer"] as const)
      expect((await h.post(path, body, await h.user(role))).status).toBe(403);
    expect((await h.post(path, body, { ...admin, csrf: "bad" })).status).toBe(403);
    expect((await h.post(path, { ...body, status: "deleted" }, admin)).status).toBe(400);
    expect(
      (await h.post(path, { ...body, confirmationEmail: "wrong@example.test" }, admin)).status,
    ).toBe(409);
    expect(
      (
        await h.post(
          `/admin/accounts/${admin.record.id}/status`,
          { ...body, confirmationEmail: admin.record.email },
          admin,
        )
      ).body.error.code,
    ).toBe("SELF_STATUS_CHANGE_FORBIDDEN");
    expect(target.record.accountStatus).toBe("active");
  });
});
