import { randomUUID } from "node:crypto";
import { describe, it, expect, vi } from "vitest";
import request from "supertest";
import { AccountSecurityService } from "../src/modules/users/account-security.service.js";
import { createAccountSecurityRepository } from "../src/modules/users/account-security.repository.js";
import type {
  AccountSecurityRepository,
  EmailChange,
} from "../src/modules/users/account-security.types.js";
import { accountEmailChanges, users } from "../src/db/schema/index.js";
import { makePrincipal, now } from "./requests.helpers.js";
import { queryDatabase, tableRow } from "./query-db.helpers.js";
import { createApp } from "../src/app.js";
import { AppError } from "../src/middleware/errors.js";
import { csrfToken } from "../src/modules/auth/crypto.js";
import { testConfig } from "./helpers.js";
import type { AuthService } from "../src/modules/auth/auth.service.js";
import type { ProfileService } from "../src/modules/users/profile.service.js";

function fixture() {
  const principal = makePrincipal();
  const repo = {
    passwordHash: vi
      .fn<AccountSecurityRepository["passwordHash"]>()
      .mockResolvedValue("hash:current"),
    changePassword: vi.fn<AccountSecurityRepository["changePassword"]>().mockResolvedValue(true),
    issueEmailChange: vi
      .fn<AccountSecurityRepository["issueEmailChange"]>()
      .mockResolvedValue(undefined),
    confirmEmailChange: vi
      .fn<AccountSecurityRepository["confirmEmailChange"]>()
      .mockResolvedValue(true),
  } satisfies AccountSecurityRepository;
  const passwords = {
    hash: vi.fn(async (value: string) => `hash:${value}`),
    verify: vi.fn(async (hash: string | null, value: string) => hash === `hash:${value}`),
    needsRehash: () => false,
  };
  const mail = {
    sendAccountCode: vi.fn(async () => {}),
    sendAccountEmailChanged: vi.fn(async () => {}),
  };
  return {
    principal,
    repo,
    passwords,
    mail,
    service: new AccountSecurityService(repo, passwords, mail, "test-secret", () => now),
  };
}
const writeSteps = (p: ReturnType<typeof makePrincipal>) => [
  { match: /from "users".*for update/, rows: [tableRow(users, p.user)] },
  { match: /from "auth_sessions"/, rows: [[p.sessionId]] },
  { match: /from "auth_identities"/, rows: [[false]] },
];
function change(p: ReturnType<typeof makePrincipal>): EmailChange {
  return {
    userId: p.user.id,
    sessionId: p.sessionId,
    currentEmail: p.user.email,
    newEmail: "new@example.test",
    currentCodeHash: "a".repeat(64),
    newCodeHash: "b".repeat(64),
    createdAt: now,
    expiresAt: new Date(now.getTime() + 600000),
    windowStart: now,
    sends: 1,
    attempts: 0,
  };
}

describe("signed-in account security", () => {
  it("requires the current password, rejects reuse and leaves Google accounts unchanged", async () => {
    const f = fixture();
    await expect(
      f.service.changePassword(f.principal, "wrong", "new-password"),
    ).rejects.toMatchObject({ code: "INVALID_CURRENT_PASSWORD" });
    await expect(f.service.changePassword(f.principal, "current", "current")).rejects.toMatchObject(
      { code: "PASSWORD_MUST_DIFFER" },
    );
    expect(f.repo.changePassword).not.toHaveBeenCalled();
    await f.service.changePassword(f.principal, "current", "new-password");
    expect(f.repo.changePassword).toHaveBeenCalledWith(
      f.principal,
      "hash:current",
      "hash:new-password",
      now,
    );
    f.repo.passwordHash.mockResolvedValueOnce(null);
    await expect(
      f.service.changePassword(f.principal, "current", "another-password"),
    ).rejects.toMatchObject({ code: "GOOGLE_PASSWORD" });
  });
  it("sends separate expiring codes to both addresses and binds their hashes to account/session/target", async () => {
    const f = fixture();
    await f.service.requestEmail(f.principal, "new@example.test");
    const pending = f.repo.issueEmailChange.mock.calls[0][1];
    expect(pending.expiresAt.getTime() - now.getTime()).toBe(600000);
    expect(pending.currentCodeHash).toMatch(/^[a-f0-9]{64}$/);
    expect(pending.newCodeHash).not.toBe(pending.currentCodeHash);
    const calls = f.mail.sendAccountCode.mock.calls as unknown as [string, string, string][];
    expect(calls[0][0]).toBe(f.principal.user.email);
    expect(calls[1][0]).toBe("new@example.test");
    expect(JSON.stringify(pending)).not.toContain(calls[0][1]);
    await f.service.confirmEmail(f.principal, "new@example.test", calls[0][1], calls[1][1]);
    expect(f.repo.confirmEmailChange).toHaveBeenLastCalledWith(
      f.principal,
      "new@example.test",
      pending.currentCodeHash,
      pending.newCodeHash,
      now,
    );
    await f.service.confirmEmail(
      { ...f.principal, sessionId: randomUUID() },
      "new@example.test",
      calls[0][1],
      calls[1][1],
    );
    expect(f.repo.confirmEmailChange.mock.calls.at(-1)![2]).not.toBe(pending.currentCodeHash);
  });
  it("reports delivery failures without confirming a change and limits guesses", async () => {
    const f = fixture();
    f.mail.sendAccountCode.mockRejectedValueOnce(new Error("SMTP unavailable"));
    await expect(f.service.requestEmail(f.principal, "new@example.test")).rejects.toMatchObject({
      code: "EMAIL_DELIVERY_FAILED",
    });
    expect(f.repo.confirmEmailChange).not.toHaveBeenCalled();
    f.repo.confirmEmailChange.mockResolvedValue(false);
    for (let i = 0; i < 5; i++)
      await expect(
        f.service.confirmEmail(f.principal, "new@example.test", "BADCODE2", "BADCODE3"),
      ).rejects.toMatchObject({ code: "INVALID_EMAIL_CHANGE_CODE" });
    await expect(
      f.service.confirmEmail(f.principal, "new@example.test", "BADCODE2", "BADCODE3"),
    ).rejects.toMatchObject({ status: 429 });
  });
  it.each(["expired", "used", "session", "email", "current-email"])(
    "rejects a %s email challenge without writing the account",
    async (kind) => {
      const p = makePrincipal(),
        pending = change(p);
      if (kind === "expired") pending.expiresAt = now;
      if (kind === "used") pending.attempts = 5;
      if (kind === "session") pending.sessionId = randomUUID();
      if (kind === "email") pending.newEmail = "other@example.test";
      if (kind === "current-email") pending.currentEmail = "old@example.test";
      const q = queryDatabase([
        ...writeSteps(p),
        { match: /from "account_email_changes"/, rows: [tableRow(accountEmailChanges, pending)] },
      ]);
      expect(
        await createAccountSecurityRepository(q.db).confirmEmailChange(
          p,
          "new@example.test",
          pending.currentCodeHash,
          pending.newCodeHash,
          now,
        ),
      ).toBe(false);
      expect(q.queries.some((row) => /update "users"/.test(row.text))).toBe(false);
      expect(q.pending).toHaveLength(0);
    },
  );
  it("commits failed guesses durably and does not change the email", async () => {
    const p = makePrincipal(),
      pending = change(p);
    const q = queryDatabase([
      ...writeSteps(p),
      { match: /from "account_email_changes"/, rows: [tableRow(accountEmailChanges, pending)] },
      { match: /update "account_email_changes"/ },
    ]);
    expect(
      await createAccountSecurityRepository(q.db).confirmEmailChange(
        p,
        pending.newEmail,
        "c".repeat(64),
        pending.newCodeHash,
        now,
      ),
    ).toBe(false);
    expect(q.queries.at(-1)?.text).toBe("commit");
    expect(q.queries.some((row) => /update "users"/.test(row.text))).toBe(false);
  });
  it("switches verified email, consumes the challenge and revokes other sessions atomically", async () => {
    const p = makePrincipal(),
      pending = change(p);
    const q = queryDatabase([
      ...writeSteps(p),
      { match: /from "account_email_changes"/, rows: [tableRow(accountEmailChanges, pending)] },
      { match: /update "account_email_changes"/ },
      { match: /update "users"/ },
      { match: /update "auth_sessions"/ },
      { match: /update "auth_tokens"/ },
      { match: /update "account_email_changes"/ },
    ]);
    expect(
      await createAccountSecurityRepository(q.db).confirmEmailChange(
        p,
        pending.newEmail,
        pending.currentCodeHash,
        pending.newCodeHash,
        now,
      ),
    ).toBe(true);
    const revoke = q.queries.find((row) => /update "auth_sessions"/.test(row.text))!;
    expect(revoke.text).toContain('"auth_sessions"."id" <>');
    expect(revoke.params).toContain(p.sessionId);
    expect(q.queries.at(-1)?.text).toBe("commit");
    expect(q.pending).toHaveLength(0);
  });
  it("enforces persisted resend cooldown and existing-email conflicts", async () => {
    const p = makePrincipal(),
      pending = change(p);
    const q = queryDatabase([
      ...writeSteps(p),
      { match: /from "users"/, rows: [] },
      { match: /from "account_email_changes"/, rows: [tableRow(accountEmailChanges, pending)] },
    ]);
    await expect(
      createAccountSecurityRepository(q.db).issueEmailChange(p, pending),
    ).rejects.toMatchObject({ status: 429 });
    const taken = queryDatabase([
      ...writeSteps(p),
      { match: /from "users"/, rows: [[randomUUID()]] },
    ]);
    await expect(
      createAccountSecurityRepository(taken.db).issueEmailChange(p, pending),
    ).rejects.toMatchObject({ code: "EMAIL_UNAVAILABLE" });
  });
  it("requires authentication and CSRF and strictly validates security payloads", async () => {
    const f = fixture(),
      config = testConfig();
    const authenticate = vi.fn(async (cookie?: string) => {
      if (!cookie) throw new AppError(401, "UNAUTHENTICATED", "Log in");
      return f.principal;
    });
    const app = createApp(config, { authenticate } as unknown as AuthService, null, undefined, {
      profiles: {
        get: vi.fn(async () => ({ email: "new@example.test" })),
      } as unknown as ProfileService,
      accountSecurity: f.service,
    });
    const post = (path: string, body: object) =>
      request(app)
        .post(`/api/v1/profile/${path}`)
        .set("Origin", config.APP_URL)
        .set("Cookie", "av_session_dev=test")
        .set("X-CSRF-Token", csrfToken(f.principal.sessionId, config.CSRF_SECRET))
        .send(body);
    expect((await request(app).get("/api/v1/profile/security")).status).toBe(401);
    expect(
      (
        await request(app)
          .post("/api/v1/profile/email/request")
          .set("Origin", config.APP_URL)
          .set("Cookie", "av_session_dev=test")
          .send({ email: "new@example.test" })
      ).status,
    ).toBe(403);
    expect((await post("email/request", { email: "bad" })).status).toBe(400);
    expect(
      (await post("email/request", { email: "new@example.test", userId: randomUUID() })).status,
    ).toBe(400);
    expect(
      (await post("password", { currentPassword: "current", newPassword: "short" })).status,
    ).toBe(400);
    expect((await post("email/request", { email: " NEW@example.test " })).status).toBe(200);
    expect(f.repo.issueEmailChange.mock.calls[0][1].newEmail).toBe("new@example.test");
  });
});
