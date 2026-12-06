import { beforeAll, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { AuthService } from "../src/modules/auth/auth.service.js";
import { createPasswordService } from "../src/modules/auth/password.service.js";
import type { GoogleProvider, PasswordService, Role } from "../src/modules/auth/auth.types.js";
import { digest, verificationDigest, passwordResetDigest } from "../src/modules/auth/crypto.js";
import { MemoryRepository, testConfig } from "./helpers.js";

let passwords: PasswordService;
beforeAll(async () => {
  passwords = await createPasswordService();
});
const secret = "a sufficiently long test password";
const origin = "http://localhost:5173";
const registration = {
  fullName: "Bidur Siwakoti",
  email: "bidur@av.test",
  password: secret,
  role: "customer" as const,
};
function harness() {
  let time = Date.now();
  const repo = new MemoryRepository(),
    sent: { email: string; code: string }[] = [];
  const mail = {
    sendStaffCredentials: vi.fn(),
    sendPasswordReset: vi.fn(async (_email: string, _code: string) => {}),
    sendVerification: vi.fn(async (email: string, code: string) => {
      sent.push({ email, code });
    }),
  };
  const auth = new AuthService(
    repo,
    passwords,
    mail,
    testConfig().CSRF_SECRET,
    () => new Date(time),
  );
  const provider: GoogleProvider = {
    authorizationUrl: (state, nonce, challenge) =>
      `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ state, nonce, code_challenge: challenge })}`,
    exchange: vi.fn(async (code: string) => {
      if (code !== "valid-code") throw new Error("provider rejected code");
      return {
        subject: "google-user-1",
        email: registration.email,
        fullName: registration.fullName,
      };
    }),
  };
  const config = testConfig(),
    app = createApp(config, auth, provider);
  const post = (path: string, body: object) =>
    request(app).post(`/api/v1${path}`).set("Origin", origin).send(body);
  async function verified(role: Role = "customer") {
    if (role === "staff") {
      const temporary = "a temporary staff password";
      const staff = await auth.provision(
        { fullName: registration.fullName, email: registration.email, role, bootstrap: true },
        temporary,
      );
      await auth.changePassword(
        (await auth.login(registration.email, temporary)).principal,
        temporary,
        secret,
      );
      return staff!;
    }
    if (role === "admin")
      await auth.provision(
        { fullName: registration.fullName, email: registration.email, role, bootstrap: true },
        secret,
      );
    else await auth.register({ ...registration, role });
    await auth.verify(registration.email, sent.at(-1)!.code);
    return [...repo.users.values()][0];
  }
  const login = () => post("/auth/login", { email: registration.email, password: secret });
  async function startGoogle(intent: "register" | "login" = "register", role = "technician") {
    const result = await post(
      "/auth/google/start",
      intent === "register" ? { intent, role } : { intent },
    );
    return {
      state: new URL(result.body.url).searchParams.get("state")!,
      cookie: result.headers["set-cookie"][0].split(";")[0],
      url: new URL(result.body.url),
    };
  }
  return {
    repo,
    auth,
    sent,
    mail,
    provider,
    app,
    post,
    verified,
    login,
    startGoogle,
    advance: (ms: number) => {
      time += ms;
    },
  };
}
const cookie = (response: { headers: Record<string, unknown> }) =>
  (response.headers["set-cookie"] as string[])[0].split(";")[0];

describe("password recovery", () => {
  const nextPassword = "a brand new sufficiently long password";
  it("blocks an in-flight old-password login when reset completes before session creation", async () => {
    const h = harness();
    await h.verified();
    await h.auth.forgotPassword(registration.email);
    const code = h.mail.sendPasswordReset.mock.calls[0][1];
    const createSession = h.repo.createSession.bind(h.repo);
    vi.spyOn(h.repo, "createSession").mockImplementationOnce(async (...args) => {
      await h.auth.resetPassword(registration.email, code, nextPassword);
      return createSession(...args);
    });
    expect((await h.login()).status).toBe(403);
    expect(h.repo.sessions.size).toBe(0);
    expect(
      (await h.post("/auth/login", { email: registration.email, password: nextPassword })).status,
    ).toBe(200);
  });
  it("allows only one successful reset for simultaneous code submissions", async () => {
    const h = harness();
    await h.verified();
    await h.auth.forgotPassword(registration.email);
    const code = h.mail.sendPasswordReset.mock.calls[0][1];
    const result = await Promise.allSettled([
      h.auth.resetPassword(registration.email, code, nextPassword),
      h.auth.resetPassword(registration.email, code, "another sufficiently long password"),
    ]);
    expect(result.filter((item) => item.status === "fulfilled")).toHaveLength(1);
    expect(result.filter((item) => item.status === "rejected")).toHaveLength(1);
  });
  it("resets once, invalidates all sessions, and requires login with the new password", async () => {
    const h = harness();
    await h.verified();
    const first = cookie(await h.login());
    const second = cookie(await h.login());
    expect((await h.post("/auth/forgot-password", { email: registration.email })).status).toBe(202);
    const code = h.mail.sendPasswordReset.mock.calls[0][1];
    expect(h.repo.resetTokens[0].hash).toBe(
      passwordResetDigest(registration.email, code, testConfig().CSRF_SECRET),
    );
    const input = { email: registration.email, code: code.toLowerCase(), password: nextPassword };
    const result = await h.post("/auth/reset-password", input);
    expect(result.status).toBe(200);
    for (const session of [first, second])
      expect((await request(h.app).get("/api/v1/auth/me").set("Cookie", session)).status).toBe(401);
    expect((await h.post("/auth/reset-password", input)).status).toBe(400);
    expect((await h.login()).status).toBe(401);
    expect(
      (await h.post("/auth/login", { email: registration.email, password: nextPassword })).status,
    ).toBe(200);
  });
  it("uses neutral responses for unknown, Google-only, and unavailable accounts", async () => {
    const h = harness();
    const unknown = await h.post("/auth/forgot-password", { email: "missing@av.test" });
    await h.auth.google(
      { subject: "only-google", email: registration.email, fullName: registration.fullName },
      { intent: "register", role: "customer" },
    );
    const google = await h.post("/auth/forgot-password", { email: registration.email });
    expect(google.body).toEqual(unknown.body);
    expect(google.status).toBe(202);
    expect(h.mail.sendPasswordReset).not.toHaveBeenCalled();
    const other = harness();
    const user = await other.verified();
    user.accountStatus = "suspended";
    expect((await other.post("/auth/forgot-password", { email: user.email })).body).toEqual(
      unknown.body,
    );
    expect(other.mail.sendPasswordReset).not.toHaveBeenCalled();
  });
  it("throttles replacements, revokes old codes, and rejects expired codes", async () => {
    const h = harness();
    await h.verified();
    const forgot = () => h.post("/auth/forgot-password", { email: registration.email });
    await forgot();
    const first = h.mail.sendPasswordReset.mock.calls[0][1];
    await forgot();
    expect(h.mail.sendPasswordReset).toHaveBeenCalledTimes(1);
    h.advance(60_001);
    await forgot();
    expect(h.repo.resetTokens[0].revokedAt).not.toBeNull();
    expect(
      (
        await h.post("/auth/reset-password", {
          email: registration.email,
          code: first,
          password: nextPassword,
        })
      ).status,
    ).toBe(400);
    const latest = h.mail.sendPasswordReset.mock.calls[1][1];
    h.advance(600_001);
    expect(
      (
        await h.post("/auth/reset-password", {
          email: registration.email,
          code: latest,
          password: nextPassword,
        })
      ).status,
    ).toBe(400);
  });
  it("does not accept verification codes as reset codes or verify email by resetting", async () => {
    const h = harness();
    await h.auth.register(registration);
    expect(
      (
        await h.post("/auth/reset-password", {
          email: registration.email,
          code: h.sent[0].code,
          password: nextPassword,
        })
      ).status,
    ).toBe(400);
    await h.auth.forgotPassword(registration.email);
    const code = h.mail.sendPasswordReset.mock.calls[0][1];
    expect((await h.post("/auth/verify-email", { email: registration.email, code })).status).toBe(
      400,
    );
    expect(
      (
        await h.post("/auth/reset-password", {
          email: "wrong@av.test",
          code,
          password: nextPassword,
        })
      ).status,
    ).toBe(400);
    expect(
      (await h.post("/auth/reset-password", { email: registration.email, code, password: "short" }))
        .status,
    ).toBe(400);
    expect(
      (
        await h.post("/auth/reset-password", {
          email: registration.email,
          code,
          password: nextPassword,
        })
      ).status,
    ).toBe(200);
    expect(
      (await h.post("/auth/login", { email: registration.email, password: nextPassword })).body
        .error.code,
    ).toBe("EMAIL_NOT_VERIFIED");
  });
  it("bounds per-email failed reset attempts", async () => {
    const h = harness();
    for (let index = 0; index < 5; index++)
      await expect(
        h.auth.resetPassword("missing@av.test", "AB2CD3EF", nextPassword),
      ).rejects.toMatchObject({ code: "INVALID_RESET_CODE" });
    await expect(
      h.auth.resetPassword("missing@av.test", "AB2CD3EF", nextPassword),
    ).rejects.toMatchObject({ code: "RATE_LIMITED" });
  });
});

describe("email registration and verification", () => {
  it("creates normalized identity and hashed token without session or secrets in response", async () => {
    const h = harness();
    const res = await h.post("/auth/register", {
      ...registration,
      email: "  BIDUR@av.test  ",
      role: "technician",
      phone: "+1 512 555 0123",
    });
    expect(res.status).toBe(202);
    expect(res.headers["set-cookie"]).toBeUndefined();
    const user = [...h.repo.users.values()][0],
      identity = h.repo.identities.get(user.id)!;
    expect(user.email).toBe(registration.email);
    expect(user.phone).toBe("+15125550123");
    expect(user.emailVerifiedAt).toBeNull();
    expect(h.repo.technicians.get(user.id)).toBe("unverified");
    expect(identity.provider).toBe("password");
    if (identity.provider === "password") {
      expect(identity.passwordHash).toMatch(/^\$argon2id\$/);
      expect(identity.passwordHash).not.toContain(secret);
    }
    expect(h.repo.tokens[0].hash).toBe(
      verificationDigest(registration.email, h.sent[0].code, testConfig().CSRF_SECRET),
    );
    expect(h.sent[0].code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(h.sent[0].code).toMatch(/[A-Z]/);
    expect(h.sent[0].code).toMatch(/[2-9]/);
    expect(h.repo.tokens[0].hash).not.toBe(digest(h.sent[0].code));
    expect(JSON.stringify(res.body)).not.toContain(h.sent[0].code);
    expect((await h.login()).body.error.code).toBe("EMAIL_NOT_VERIFIED");
  });
  it.each(["admin", "staff", "other"])("rejects public role %s", async (role) => {
    expect((await harness().post("/auth/register", { ...registration, role })).status).toBe(400);
  });
  it.each([
    { accountStatus: "active" },
    { status: "verified" },
    { createdBy: "forged" },
    { provider: "google" },
  ])("rejects forged privileged fields %j", async (extra) => {
    expect((await harness().post("/auth/register", { ...registration, ...extra })).status).toBe(
      400,
    );
  });
  it("requires a long password and country code for optional phone", async () => {
    const h = harness();
    expect((await h.post("/auth/register", { ...registration, password: "short" })).status).toBe(
      400,
    );
    const invalidPhone = await h.post("/auth/register", { ...registration, phone: "5125550123" });
    expect(invalidPhone.status).toBe(400);
    expect(invalidPhone.body.error.message).toContain("country code");
  });
  it("rejects duplicate registration clearly without overwriting the existing account", async () => {
    const h = harness(),
      a = await h.post("/auth/register", registration);
    const b = await h.post("/auth/register", {
      ...registration,
      role: "technician",
      fullName: "Attacker",
      password: "another long password",
    });
    expect(a.status).toBe(202);
    expect(b.status).toBe(409);
    expect(b.body.error.code).toBe("EMAIL_ALREADY_REGISTERED");
    expect(b.body.error.message).toContain("already registered");
    expect(h.repo.users.size).toBe(1);
    expect(h.sent).toHaveLength(1);
    expect([...h.repo.users.values()][0].fullName).toBe(registration.fullName);
  });
  it("directs password registration for a Google email to Continue with Google", async () => {
    const h = harness();
    await h.auth.google(
      {
        subject: "existing-google-user",
        email: registration.email,
        fullName: registration.fullName,
      },
      { intent: "register", role: "technician" },
    );
    h.repo.sessions.clear();
    const user = [...h.repo.users.values()][0];
    const response = await h.post("/auth/register", {
      ...registration,
      email: "  BIDUR@av.test  ",
      fullName: "Different Name",
    });
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("EMAIL_REGISTERED_WITH_GOOGLE");
    expect(response.body.error.message).toContain("Use Continue with Google to log in");
    expect(user.fullName).toBe(registration.fullName);
    expect(user.role).toBe("technician");
    expect(h.repo.identities.get(user.id)).toEqual({
      provider: "google",
      subject: "existing-google-user",
    });
    expect(h.repo.users.size).toBe(1);
    expect(h.repo.sessions.size).toBe(0);
    expect(h.repo.tokens).toHaveLength(0);
    expect(h.mail.sendVerification).not.toHaveBeenCalled();
  });
  it("handles a Google account created concurrently with password registration", async () => {
    const h = harness();
    const create = h.repo.createAccount.bind(h.repo);
    vi.spyOn(h.repo, "createAccount").mockImplementationOnce(async () => {
      await create(
        {
          fullName: registration.fullName,
          email: registration.email,
          role: "customer",
          identity: { provider: "google", subject: "concurrent-google-user" },
        },
        { method: "google", now: new Date() },
      );
      return null;
    });
    const response = await h.post("/auth/register", registration);
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("EMAIL_REGISTERED_WITH_GOOGLE");
    expect(h.repo.users.size).toBe(1);
    expect(h.mail.sendVerification).not.toHaveBeenCalled();
  });
  it("consumes codes once, including simultaneous requests; GET cannot verify", async () => {
    const h = harness();
    await h.auth.register(registration);
    const token = h.sent[0].code;
    expect((await request(h.app).get(`/api/v1/auth/verify-email?code=${token}`)).status).toBe(404);
    expect([...h.repo.users.values()][0].emailVerifiedAt).toBeNull();
    const results = await Promise.all([
      h.post("/auth/verify-email", { email: registration.email, code: token }),
      h.post("/auth/verify-email", { email: registration.email, code: token }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
  });
  it("rejects expired codes and revoked replacements", async () => {
    const h = harness();
    await h.auth.register(registration);
    const original = h.sent[0].code;
    h.advance(11 * 60_000);
    expect(
      (await h.post("/auth/verify-email", { email: registration.email, code: original })).status,
    ).toBe(400);
    await h.auth.resend(registration.email);
    expect(h.repo.tokens[0].revokedAt).not.toBeNull();
    expect(
      (await h.post("/auth/verify-email", { email: registration.email, code: original })).status,
    ).toBe(400);
    expect(
      (await h.post("/auth/verify-email", { email: registration.email, code: h.sent[1].code }))
        .status,
    ).toBe(200);
  });
  it("accepts lowercase pasted codes and normalized email", async () => {
    const h = harness();
    await h.auth.register(registration);
    expect(
      (
        await h.post("/auth/verify-email", {
          email: "  BIDUR@av.test  ",
          code: ` ${h.sent[0].code.toLowerCase()} `,
        })
      ).status,
    ).toBe(200);
  });
  it("binds verification to the submitted account and rejects unknown emails neutrally", async () => {
    const h = harness();
    await h.auth.register(registration);
    await h.auth.register({ ...registration, email: "second@av.test" });
    const wrong = await h.post("/auth/verify-email", {
      email: "second@av.test",
      code: h.sent[0].code,
    });
    const unknown = await h.post("/auth/verify-email", {
      email: "unknown@av.test",
      code: h.sent[0].code,
    });
    expect(wrong.status).toBe(400);
    expect(unknown.body).toEqual(wrong.body);
    expect([...h.repo.users.values()].every((user) => !user.emailVerifiedAt)).toBe(true);
    expect(
      (await h.post("/auth/verify-email", { email: registration.email, code: h.sent[0].code }))
        .status,
    ).toBe(200);
  });
  it("limits verification attempts per email even across changed codes", async () => {
    const h = harness();
    await h.auth.register(registration);
    for (let i = 0; i < 5; i++)
      expect(
        (await h.post("/auth/verify-email", { email: registration.email, code: "00000000" }))
          .status,
      ).toBe(400);
    const limited = await h.post("/auth/verify-email", {
      email: registration.email,
      code: h.sent[0].code,
    });
    expect(limited.status).toBe(429);
    expect(limited.headers["retry-after"]).toBeDefined();
    expect([...h.repo.users.values()][0].emailVerifiedAt).toBeNull();
  });
  it.each(["SHORT", "TOOLONG99", "ABCD-E23", "1234 567"])(
    "rejects malformed code %s",
    async (code) => {
      expect(
        (await harness().post("/auth/verify-email", { email: registration.email, code })).status,
      ).toBe(400);
    },
  );
  it("rejects the old token-only verification request", async () => {
    expect((await harness().post("/auth/verify-email", { token: "t".repeat(43) })).status).toBe(
      400,
    );
  });
  it("resend has cooldown, neutral account responses, and hourly cap", async () => {
    const h = harness();
    await h.auth.register(registration);
    const a = await h.post("/auth/resend-verification", { email: registration.email });
    const b = await h.post("/auth/resend-verification", { email: "unknown@av.test" });
    expect(a.body).toEqual(b.body);
    expect(h.sent).toHaveLength(1);
    for (let i = 0; i < 5; i++) {
      h.advance(60_001);
      await h.auth.resend(registration.email);
    }
    expect(h.sent).toHaveLength(5);
    expect(h.repo.tokens.filter((t) => !t.revokedAt && !t.consumedAt)).toHaveLength(1);
  });
  it("SMTP failure leaves an unverified recoverable account", async () => {
    const h = harness(),
      log = vi.spyOn(console, "error").mockImplementation(() => {});
    h.mail.sendVerification.mockRejectedValueOnce(new Error("test SMTP failure"));
    expect((await h.post("/auth/register", registration)).status).toBe(202);
    expect(h.repo.users.size).toBe(1);
    expect([...h.repo.users.values()][0].emailVerifiedAt).toBeNull();
    h.advance(60_001);
    await h.auth.resend(registration.email);
    expect(h.sent).toHaveLength(1);
    log.mockRestore();
  });
});

describe("sessions and backend authorization", () => {
  it.each(["customer", "technician", "staff", "admin"] as const)(
    "authorizes %s dashboard only",
    async (role) => {
      const h = harness();
      await h.verified(role);
      const signedIn = await h.login();
      expect(signedIn.status).toBe(200);
      expect(signedIn.body.dashboardPath).toBe(`/${role}/dashboard`);
      const sessionCookie = cookie(signedIn),
        raw = sessionCookie.split("=")[1];
      expect(h.repo.sessions.has(digest(raw))).toBe(true);
      expect(h.repo.sessions.has(raw)).toBe(false);
      expect(signedIn.headers["set-cookie"][0]).toContain("HttpOnly");
      expect(signedIn.headers["set-cookie"][0]).toContain("SameSite=Lax");
      expect(signedIn.headers["cache-control"]).toBe("no-store");
      const own = await request(h.app)
        .get(`/api/v1/${role}/dashboard`)
        .set("Cookie", sessionCookie);
      expect(own.status).toBe(200);
      expect(own.body.message).toContain(`Bidur Siwakoti with role '${role}'`);
      if (role === "technician")
        expect(own.body.verificationMessage).toContain("You are not verified.");
      const other = role === "admin" ? "staff" : "admin";
      expect(
        (await request(h.app).get(`/api/v1/${other}/dashboard`).set("Cookie", sessionCookie))
          .status,
      ).toBe(403);
      expect(
        (await request(h.app).get("/api/v1/auth/me").set("Cookie", sessionCookie)).body,
      ).not.toHaveProperty("passwordHash");
    },
  );
  it("requires CSRF for logout, revokes current device only, and rejects replay", async () => {
    const h = harness();
    await h.verified();
    const a = await h.login(),
      b = await h.login();
    expect((await h.post("/auth/logout", {}).set("Cookie", cookie(a))).status).toBe(403);
    expect(
      (
        await h
          .post("/auth/logout", {})
          .set("Cookie", cookie(a))
          .set("X-CSRF-Token", a.body.csrfToken)
      ).status,
    ).toBe(204);
    expect((await request(h.app).get("/api/v1/auth/me").set("Cookie", cookie(a))).status).toBe(401);
    expect((await request(h.app).get("/api/v1/auth/me").set("Cookie", cookie(b))).status).toBe(200);
    expect((await h.post("/auth/logout", {})).status).toBe(204);
  });
  it("uses current account status and role instead of stale session claims", async () => {
    const h = harness(),
      user = await h.verified(),
      login = await h.login(),
      session = cookie(login);
    user.role = "staff";
    expect(
      (await request(h.app).get("/api/v1/staff/dashboard").set("Cookie", session)).status,
    ).toBe(200);
    user.accountStatus = "suspended";
    expect((await request(h.app).get("/api/v1/auth/me").set("Cookie", session)).status).toBe(403);
    user.accountStatus = "deactivated";
    expect((await h.login()).status).toBe(403);
  });
  it("expires sessions and fails closed for missing technician profiles", async () => {
    const h = harness(),
      user = await h.verified("technician"),
      login = await h.login();
    h.repo.technicians.delete(user.id);
    expect(
      (await request(h.app).get("/api/v1/auth/me").set("Cookie", cookie(login))).body.error.code,
    ).toBe("TECHNICIAN_PROFILE_MISSING");
    h.advance(24 * 3_600_000 + 1);
    expect((await request(h.app).get("/api/v1/auth/me").set("Cookie", cookie(login))).status).toBe(
      401,
    );
  });
  it("does not reveal unknown emails through credential errors and rate limits", async () => {
    const h = harness();
    await h.verified();
    const a = await h.post("/auth/login", { email: registration.email, password: "wrong" });
    const b = await h.post("/auth/login", { email: "unknown@av.test", password: "wrong" });
    expect(a.status).toBe(401);
    expect(a.body).toEqual(b.body);
    for (let i = 0; i < 4; i++)
      await h.post("/auth/login", { email: "unknown@av.test", password: "wrong" });
    const limited = await h.post("/auth/login", { email: "unknown@av.test", password: "wrong" });
    expect(limited.status).toBe(429);
    expect(limited.headers["retry-after"]).toBeDefined();
  });
  it("enforces Origin, JSON-only mutations, and body bounds", async () => {
    const h = harness();
    expect((await request(h.app).post("/api/v1/auth/register").send(registration)).status).toBe(
      403,
    );
    expect(
      (
        await request(h.app)
          .post("/api/v1/auth/register")
          .set("Origin", "https://evil.test")
          .send(registration)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(h.app)
          .post("/api/v1/auth/login")
          .set("Origin", origin)
          .type("form")
          .send(registration)
      ).status,
    ).toBe(415);
    expect(
      (await h.post("/auth/register", { ...registration, fullName: "x".repeat(20_000) })).status,
    ).toBe(413);
    expect(h.repo.users.size).toBe(0);
  });
  it("returns 503 rather than authorization on database failure", async () => {
    const h = harness();
    await h.verified();
    const login = await h.login();
    h.repo.fail = true;
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await request(h.app).get("/api/v1/auth/me").set("Cookie", cookie(login));
    expect(result.status).toBe(503);
    expect(result.body.error.code).toBe("SERVICE_UNAVAILABLE");
    expect(JSON.stringify(result.body)).not.toContain("simulated database");
    log.mockRestore();
  });
});

describe("Google account flow (provider mocked)", () => {
  it("registers and logs in a Google technician directly without issuing email codes", async () => {
    const h = harness(),
      tx = await h.startGoogle();
    expect(tx.url.searchParams.get("code_challenge")).toHaveLength(43);
    expect(tx.url.searchParams.get("nonce")).toHaveLength(43);
    const res = await request(h.app)
      .get("/api/v1/auth/google/callback")
      .query({ state: tx.state, code: "valid-code" })
      .set("Cookie", tx.cookie);
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe(`${origin}/auth/google/complete?outcome=success`);
    expect(h.repo.sessions.size).toBe(1);
    const user = [...h.repo.users.values()][0];
    expect(user.role).toBe("technician");
    expect(h.repo.identities.get(user.id)).toEqual({
      provider: "google",
      subject: "google-user-1",
    });
    expect(user.emailVerifiedAt).not.toBeNull();
    expect(h.repo.tokens).toHaveLength(0);
    expect(h.mail.sendVerification).not.toHaveBeenCalled();
    expect((await h.login()).status).toBe(401);
    const login = await h.startGoogle("login"),
      done = await request(h.app)
        .get("/api/v1/auth/google/callback")
        .query({ state: login.state, code: "valid-code" })
        .set("Cookie", login.cookie);
    expect(done.headers.location).toContain("outcome=success");
    expect(h.repo.sessions.size).toBe(2);
    const rawSessionCookie = (done.headers["set-cookie"] as unknown as string[])
      .find((v) => v.startsWith("av_session_dev="))!
      .split(";")[0];
    expect(
      (await request(h.app).get("/api/v1/auth/me").set("Cookie", rawSessionCookie)).body.user
        .technicianStatus,
    ).toBe("unverified");
  });
  it("verifies a previously unverified linked Google account on its next sign-in", async () => {
    const h = harness();
    await h.auth.google(
      { subject: "google-user-1", email: registration.email, fullName: registration.fullName },
      { intent: "register", role: "customer" },
    );
    const user = [...h.repo.users.values()][0];
    user.emailVerifiedAt = null;
    h.repo.sessions.clear();
    const now = new Date();
    await h.repo.issueVerification(user.email, {
      hash: verificationDigest(user.email, "AB2CD3EF", testConfig().CSRF_SECRET),
      now,
      expiresAt: new Date(now.getTime() + 600_000),
    });
    const tx = await h.startGoogle("login");
    const done = await request(h.app)
      .get("/api/v1/auth/google/callback")
      .query({ state: tx.state, code: "valid-code" })
      .set("Cookie", tx.cookie);
    expect(done.headers.location).toContain("outcome=success");
    expect(user.emailVerifiedAt).not.toBeNull();
    expect(h.repo.tokens[0].revokedAt).not.toBeNull();
    expect(h.mail.sendVerification).not.toHaveBeenCalled();
  });
  it("does not verify a different stored email or bypass account suspension", async () => {
    const h = harness();
    const identity = {
      subject: "google-user-1",
      email: registration.email,
      fullName: registration.fullName,
    };
    await h.auth.google(identity, { intent: "register", role: "technician" });
    const user = [...h.repo.users.values()][0];
    user.emailVerifiedAt = null;
    h.repo.sessions.clear();
    await expect(
      h.auth.google({ ...identity, email: "changed@av.test" }, { intent: "login" }),
    ).rejects.toMatchObject({ code: "GOOGLE_EMAIL_MISMATCH" });
    expect(user.emailVerifiedAt).toBeNull();
    expect(h.repo.sessions.size).toBe(0);
    user.accountStatus = "suspended";
    await expect(h.auth.google(identity, { intent: "login" })).rejects.toMatchObject({
      code: "ACCOUNT_UNAVAILABLE",
    });
    expect(user.emailVerifiedAt).toBeNull();
    expect(h.repo.technicians.get(user.id)).toBe("unverified");
  });
  it("never auto-links a matching email or creates users from unknown login", async () => {
    const h = harness();
    await h.verified();
    const tx = await h.startGoogle();
    const result = await request(h.app)
      .get("/api/v1/auth/google/callback")
      .query({ state: tx.state, code: "valid-code" })
      .set("Cookie", tx.cookie);
    expect(result.headers.location).toContain("google_password_login_required");
    expect(h.repo.users.size).toBe(1);
    expect(h.repo.sessions.size).toBe(0);
    const h2 = harness(),
      tx2 = await h2.startGoogle("login");
    const missing = await request(h2.app)
      .get("/api/v1/auth/google/callback")
      .query({ state: tx2.state, code: "valid-code" })
      .set("Cookie", tx2.cookie);
    expect(missing.headers.location).toContain("google_registration_required");
    expect(h2.repo.users.size).toBe(0);
  });
  it.each(["login", "register"] as const)(
    "directs a password-registered email to password login from Google %s",
    async (intent) => {
      const h = harness();
      await h.auth.register(registration);
      const user = [...h.repo.users.values()][0];
      const originalIdentity = h.repo.identities.get(user.id);
      const tx = await h.startGoogle(intent);
      const response = await request(h.app)
        .get("/api/v1/auth/google/callback")
        .query({ state: tx.state, code: "valid-code" })
        .set("Cookie", tx.cookie);
      expect(response.headers.location).toBe(
        `${origin}/auth/google/complete?outcome=google_password_login_required`,
      );
      expect(h.repo.identities.get(user.id)).toEqual(originalIdentity);
      expect(user.emailVerifiedAt).toBeNull();
      expect(h.repo.sessions.size).toBe(0);
      expect(h.repo.users.size).toBe(1);
    },
  );
  it("rechecks duplicate-email races before choosing the Google error message", async () => {
    const h = harness();
    const create = h.repo.createAccount.bind(h.repo);
    vi.spyOn(h.repo, "createAccount").mockImplementationOnce(async (_account, _verification) => {
      await create(
        {
          fullName: registration.fullName,
          email: registration.email,
          role: "customer",
          identity: { provider: "password", passwordHash: "test-hash" },
        },
        {
          method: "email_code",
          token: {
            hash: "a".repeat(64),
            now: new Date(),
            expiresAt: new Date(Date.now() + 600_000),
          },
        },
      );
      return null;
    });
    const tx = await h.startGoogle();
    const response = await request(h.app)
      .get("/api/v1/auth/google/callback")
      .query({ state: tx.state, code: "valid-code" })
      .set("Cookie", tx.cookie);
    expect(response.headers.location).toContain("google_password_login_required");
    expect(h.repo.sessions.size).toBe(0);
    expect(h.repo.users.size).toBe(1);
  });
  it("rejects missing/wrong binding and state replay before contacting provider", async () => {
    const h = harness(),
      tx = await h.startGoogle();
    const bad = await request(h.app)
      .get("/api/v1/auth/google/callback")
      .query({ state: tx.state, code: "valid-code" });
    expect(bad.headers.location).toContain("outcome=invalid_oauth_state");
    const replay = await request(h.app)
      .get("/api/v1/auth/google/callback")
      .query({ state: tx.state, code: "valid-code" })
      .set("Cookie", tx.cookie);
    expect(replay.headers.location).toContain("outcome=invalid_oauth_state");
    expect(h.provider.exchange).not.toHaveBeenCalled();
    expect(h.repo.users.size).toBe(0);
  });
  it("handles cancelled consent and provider errors without sessions", async () => {
    const h = harness(),
      tx = await h.startGoogle();
    const cancelled = await request(h.app)
      .get("/api/v1/auth/google/callback")
      .query({ state: tx.state, error: "access_denied" })
      .set("Cookie", tx.cookie);
    expect(cancelled.headers.location).toContain("outcome=cancelled");
    const tx2 = await h.startGoogle(),
      failed = await request(h.app)
        .get("/api/v1/auth/google/callback")
        .query({ state: tx2.state, code: "invalid-code" })
        .set("Cookie", tx2.cookie);
    expect(failed.headers.location).toContain("outcome=google_provider_error");
    expect(h.repo.sessions.size).toBe(0);
  });
  it("rejects privileged Google roles and request-flow technician registration", async () => {
    const h = harness();
    expect((await h.post("/auth/google/start", { intent: "register", role: "admin" })).status).toBe(
      400,
    );
    expect(
      (
        await h.post("/auth/google/start", {
          intent: "register",
          role: "technician",
          serviceRequest: true,
        })
      ).status,
    ).toBe(400);
    const withoutGoogle = createApp(testConfig(), h.auth, null);
    expect(
      (
        await request(withoutGoogle)
          .post("/api/v1/auth/google/start")
          .set("Origin", origin)
          .send({ intent: "login" })
      ).status,
    ).toBe(503);
  });
});
