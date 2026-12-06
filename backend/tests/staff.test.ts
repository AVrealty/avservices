import { beforeAll, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { AuthService } from "../src/modules/auth/auth.service.js";
import { StaffService } from "../src/modules/admin/staff.service.js";
import { createPasswordService } from "../src/modules/auth/password.service.js";
import type { PasswordService } from "../src/modules/auth/auth.types.js";
import { MemoryRepository, testConfig } from "./helpers.js";
import { MemoryStaffRepository } from "./staff.helpers.js";

let passwords: PasswordService;
beforeAll(async () => {
  passwords = await createPasswordService();
});
const origin = "http://localhost:5173",
  permanent = "NewStaffPwd1",
  adminPassword = "AdminPassword12345";
const input = { fullName: "Staff Member", email: "staff@example.test" };
const cookie = (res: request.Response) =>
  (res.headers["set-cookie"] as unknown as string[])[0].split(";")[0];
async function harness() {
  let time = Date.now();
  const repo = new MemoryRepository();
  const mail = {
    sendVerification: vi.fn(),
    sendPasswordReset: vi.fn(),
    sendStaffCredentials: vi.fn(),
  };
  const now = () => new Date(time);
  const auth = new AuthService(repo, passwords, mail, testConfig().CSRF_SECRET, now);
  const staff = new StaffService(new MemoryStaffRepository(repo), passwords, mail, now);
  const app = createApp(testConfig(), auth, null, staff);
  const post = (path: string, body: object, session?: { cookie: string; csrfToken: string }) => {
    const call = request(app).post(`/api/v1${path}`).set("Origin", origin);
    if (session) call.set("Cookie", session.cookie).set("X-CSRF-Token", session.csrfToken);
    return call.send(body);
  };
  const user = await auth.provision(
    { fullName: "Admin Member", email: "admin@example.test", role: "admin", bootstrap: true },
    adminPassword,
  );
  user!.emailVerifiedAt = now();
  const login = async (email: string, password: string) => post("/auth/login", { email, password });
  const adminLogin = await login(user!.email, adminPassword);
  const admin = { cookie: cookie(adminLogin), csrfToken: adminLogin.body.csrfToken };
  const create = () => post("/admin/staff", input, admin);
  const staffLogin = async () => {
    const result = await login(input.email, mail.sendStaffCredentials.mock.calls.at(-1)![2]);
    return { cookie: cookie(result), csrfToken: result.body.csrfToken, result };
  };
  return {
    repo,
    mail,
    auth,
    app,
    admin,
    post,
    login,
    create,
    staffLogin,
    advance: (ms: number) => {
      time += ms;
    },
  };
}
describe("admin staff onboarding", () => {
  it("checks password-change CSRF and never promotes a restricted cookie by clearing a flag", async () => {
    const h = await harness();
    await h.create();
    const pending = await h.staffLogin();
    const temporary = h.mail.sendStaffCredentials.mock.calls[0][2];
    expect(
      (
        await h.post(
          "/auth/change-password",
          { currentPassword: temporary, newPassword: permanent },
          { ...pending, csrfToken: "wrong" },
        )
      ).status,
    ).toBe(403);
    h.repo.onboarding.delete(pending.result.body.user.id);
    expect(
      (await request(h.app).get("/api/v1/auth/me").set("Cookie", pending.cookie)).body
        .passwordChangeRequired,
    ).toBe(true);
    expect(
      (await request(h.app).get("/api/v1/staff/dashboard").set("Cookie", pending.cookie)).body.error
        .code,
    ).toBe("PASSWORD_CHANGE_REQUIRED");
  });
  it("allows only one concurrent initial password change", async () => {
    const h = await harness();
    await h.create();
    const pending = await h.staffLogin();
    const principal = await h.auth.restore(pending.cookie.split("=")[1]);
    const temporary = h.mail.sendStaffCredentials.mock.calls[0][2];
    const result = await Promise.allSettled([
      h.auth.changePassword(principal, temporary, permanent),
      h.auth.changePassword(principal, temporary, "OtherStaffPwd1"),
    ]);
    expect(result.filter((item) => item.status === "fulfilled")).toHaveLength(1);
    expect(result.filter((item) => item.status === "rejected")).toHaveLength(1);
  });
  it("rechecks account status for an already logged-in admin", async () => {
    const h = await harness();
    [...h.repo.users.values()].find((u) => u.role === "admin")!.accountStatus = "suspended";
    expect((await h.create()).status).toBe(403);
    expect(h.mail.sendStaffCredentials).not.toHaveBeenCalled();
  });
  it("creates staff without verification and never exposes credentials to the admin", async () => {
    const h = await harness();
    const res = await h.create();
    expect(res.status).toBe(201);
    const staff = h.repo.users.get(res.body.staff.id)!;
    expect(staff.role).toBe("staff");
    expect(staff.createdBy).toBe([...h.repo.users.values()].find((u) => u.role === "admin")!.id);
    expect(staff.emailVerifiedAt).toBeNull();
    expect(h.repo.tokens.filter((t) => t.userId === staff.id)).toHaveLength(0);
    const temporary = h.mail.sendStaffCredentials.mock.calls[0][2];
    expect(temporary).toHaveLength(12);
    expect(JSON.stringify(res.body)).not.toContain(temporary);
    expect(JSON.stringify(res.body)).not.toContain("passwordHash");
    const signin = await h.staffLogin();
    expect(signin.result.body).toMatchObject({
      passwordChangeRequired: true,
      nextPath: "/change-password",
      user: { emailVerificationRequired: false },
    });
    expect(signin.result.status).toBe(200);
    expect(
      (await request(h.app).get("/api/v1/staff/dashboard").set("Cookie", signin.cookie)).body.error
        .code,
    ).toBe("PASSWORD_CHANGE_REQUIRED");
    expect(
      (await request(h.app).get("/api/v1/auth/me").set("Cookie", signin.cookie)).body
        .passwordChangeRequired,
    ).toBe(true);
  });
  it("requires a different 12-character password, revokes every session, and permits fresh login", async () => {
    const h = await harness();
    await h.create();
    const first = await h.staffLogin(),
      second = await h.staffLogin();
    const temporary = h.mail.sendStaffCredentials.mock.calls[0][2];
    expect(
      (
        await h.post(
          "/auth/change-password",
          { currentPassword: "wrong", newPassword: permanent },
          first,
        )
      ).body.error.code,
    ).toBe("INVALID_CURRENT_PASSWORD");
    expect(
      (
        await h.post(
          "/auth/change-password",
          { currentPassword: temporary, newPassword: "short" },
          first,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await h.post(
          "/auth/change-password",
          { currentPassword: temporary, newPassword: temporary },
          first,
        )
      ).body.error.code,
    ).toBe("PASSWORD_MUST_DIFFER");
    expect(
      (
        await h.post(
          "/auth/change-password",
          { currentPassword: temporary, newPassword: permanent },
          first,
        )
      ).status,
    ).toBe(200);
    for (const session of [first, second])
      expect(
        (await request(h.app).get("/api/v1/auth/me").set("Cookie", session.cookie)).status,
      ).toBe(401);
    expect((await h.login(input.email, temporary)).status).toBe(401);
    const signin = await h.login(input.email, permanent);
    expect(signin.status).toBe(200);
    expect(signin.body.passwordChangeRequired).toBe(false);
    expect(
      (await request(h.app).get("/api/v1/staff/dashboard").set("Cookie", cookie(signin))).status,
    ).toBe(200);
    expect(
      (await h.post(`/admin/staff/${signin.body.user.id}/resend-onboarding`, {}, h.admin)).body
        .error.code,
    ).toBe("ONBOARDING_COMPLETE");
  });
  it("rejects unauthorized creation, invalid CSRF, duplicate emails, and role injection", async () => {
    const h = await harness();
    expect((await h.post("/admin/staff", input)).status).toBe(401);
    expect((await h.post("/admin/staff", input, { ...h.admin, csrfToken: "wrong" })).status).toBe(
      403,
    );
    expect((await h.post("/admin/staff", { ...input, role: "admin" }, h.admin)).status).toBe(400);
    expect(
      (await h.post("/admin/staff", { ...input, email: "admin@example.test" }, h.admin)).status,
    ).toBe(409);
    await h.create();
    expect((await h.create()).status).toBe(409);
    const pending = await h.staffLogin();
    expect(
      (await h.post("/admin/staff", { ...input, email: "other@example.test" }, pending)).status,
    ).toBe(403);
    const id = pending.result.body.user.id;
    h.repo.onboarding.delete(id);
    const normal = await h.login(input.email, h.mail.sendStaffCredentials.mock.calls[0][2]);
    expect(
      (
        await h.post(
          "/admin/staff",
          { ...input, email: "other@example.test" },
          { cookie: cookie(normal), csrfToken: normal.body.csrfToken },
        )
      ).status,
    ).toBe(403);
  });
  it("preserves accounts on mail failure and replaces temporary credentials on resend", async () => {
    const h = await harness();
    h.mail.sendStaffCredentials.mockRejectedValueOnce(new Error("SMTP unavailable"));
    const created = await h.create();
    expect(created.status).toBe(201);
    expect(created.body.delivery).toBe("unconfirmed");
    const first = h.mail.sendStaffCredentials.mock.calls[0][2],
      id = created.body.staff.id;
    const session = await h.staffLogin();
    expect((await h.post(`/admin/staff/${id}/resend-onboarding`, {}, h.admin)).status).toBe(429);
    h.advance(60_001);
    expect((await h.post(`/admin/staff/${id}/resend-onboarding`, {}, h.admin)).status).toBe(200);
    expect((await h.login(input.email, first)).status).toBe(401);
    expect((await request(h.app).get("/api/v1/auth/me").set("Cookie", session.cookie)).status).toBe(
      401,
    );
    expect((await h.staffLogin()).result.status).toBe(200);
  });
  it("expires temporary credentials and blocks suspended staff", async () => {
    const h = await harness();
    const created = await h.create();
    const temporary = h.mail.sendStaffCredentials.mock.calls[0][2];
    const staff = h.repo.users.get(created.body.staff.id)!;
    staff.accountStatus = "suspended";
    expect((await h.login(input.email, temporary)).status).toBe(403);
    staff.accountStatus = "active";
    h.advance(24 * 3_600_000 + 1);
    expect((await h.login(input.email, temporary)).body.error.code).toBe(
      "TEMPORARY_CREDENTIALS_EXPIRED",
    );
  });
  it("lists only safe staff projections with bounded pagination", async () => {
    const h = await harness();
    await h.create();
    const result = await request(h.app)
      .get("/api/v1/admin/staff?page=1")
      .set("Cookie", h.admin.cookie);
    expect(result.status).toBe(200);
    expect(result.body.staff).toHaveLength(1);
    expect(result.body.staff[0].email).toBe(input.email);
    expect(JSON.stringify(result.body)).not.toContain("passwordHash");
    expect(
      (await request(h.app).get("/api/v1/admin/staff?page=0").set("Cookie", h.admin.cookie)).status,
    ).toBe(400);
  });
  it("satisfies initial setup through a valid reset code without re-enabling old sessions", async () => {
    const h = await harness();
    await h.create();
    const pending = await h.staffLogin();
    await h.post("/auth/forgot-password", { email: input.email });
    const code = h.mail.sendPasswordReset.mock.calls[0][1];
    expect(
      (await h.post("/auth/reset-password", { email: input.email, code, password: permanent }))
        .status,
    ).toBe(200);
    expect(
      (await request(h.app).get("/api/v1/staff/dashboard").set("Cookie", pending.cookie)).status,
    ).toBe(401);
    expect((await h.login(input.email, permanent)).body.passwordChangeRequired).toBe(false);
  });
});
