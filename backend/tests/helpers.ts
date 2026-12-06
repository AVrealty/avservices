import { randomUUID } from "node:crypto";
import type {
  AccountVerification,
  AuthRepository,
  NewAccount,
  TokenInput,
  User,
} from "../src/modules/auth/auth.types.js";
import { parseEnv } from "../src/config/env.js";

// Test-only repository. No PostgreSQL connection, DDL, or migration execution.
export class MemoryRepository implements AuthRepository {
  users = new Map<string, User>();
  identities = new Map<string, NewAccount["identity"]>();
  technicians = new Map<string, "unverified" | "verified">();
  avatarUrls = new Map<string, string>();
  onboarding = new Map<string, { expiresAt: Date; updatedAt: Date }>();
  tokens: Array<TokenInput & { userId: string; consumedAt: Date | null; revokedAt: Date | null }> =
    [];
  sessions = new Map<
    string,
    { id: string; userId: string; expiresAt: Date; revoked: boolean; passwordChangeOnly?: boolean }
  >();
  resetTokens: Array<
    TokenInput & { userId: string; consumedAt: Date | null; revokedAt: Date | null }
  > = [];
  async issuePasswordReset(email: string, token: TokenInput) {
    this.check();
    const account = await this.findPassword(email);
    if (!account?.passwordHash || account.user.accountStatus !== "active") return null;
    const recent = this.resetTokens.filter(
      (t) => t.userId === account.user.id && t.now.getTime() >= token.now.getTime() - 3_600_000,
    );
    if (
      recent.length >= 5 ||
      (recent.at(-1) && token.now.getTime() - recent.at(-1)!.now.getTime() < 60_000)
    )
      return null;
    for (const t of this.resetTokens)
      if (t.userId === account.user.id && !t.consumedAt && !t.revokedAt) t.revokedAt = token.now;
    this.resetTokens.push({ ...token, userId: account.user.id, consumedAt: null, revokedAt: null });
    return account.user;
  }
  async resetPassword(
    email: string,
    hash: string,
    passwordHash: string,
    now: Date,
    expectedPasswordHash?: string,
  ) {
    this.check();
    const account = await this.findPassword(email);
    if (!account?.passwordHash || account.user.accountStatus !== "active") return false;
    if (expectedPasswordHash && account.passwordHash !== expectedPasswordHash) return false;
    const token = this.resetTokens.find(
      (t) =>
        t.userId === account.user.id &&
        t.hash === hash &&
        !t.consumedAt &&
        !t.revokedAt &&
        t.expiresAt > now,
    );
    if (!token) return false;
    token.consumedAt = now;
    this.identities.set(account.user.id, { provider: "password", passwordHash });
    this.onboarding.delete(account.user.id);
    for (const session of this.sessions.values())
      if (session.userId === account.user.id) session.revoked = true;
    return true;
  }
  fail = false;
  private check() {
    if (this.fail) throw new Error("simulated database outage");
  }
  async createAccount(input: NewAccount, verification: AccountVerification) {
    this.check();
    if (
      [...this.users.values()].some((u) => u.email === input.email) ||
      (input.identity.provider === "google" &&
        [...this.identities.values()].some(
          (i) =>
            i.provider === "google" &&
            input.identity.provider === "google" &&
            i.subject === input.identity.subject,
        ))
    )
      return null;
    const now = verification.method === "email_code" ? verification.token.now : verification.now;
    const user: User = {
      id: randomUUID(),
      fullName: input.fullName,
      email: input.email,
      phone: input.phone ?? null,
      secondaryPhone: null,
      role: input.role,
      accountStatus: "active",
      avatarAssetId: null,
      emailVerifiedAt: verification.method === "google" ? now : null,
      createdBy: input.createdBy ?? null,
      lastLoginAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.users.set(user.id, user);
    this.identities.set(user.id, input.identity);
    if (verification.method === "staff")
      this.onboarding.set(user.id, {
        expiresAt: new Date(now.getTime() + 24 * 3_600_000),
        updatedAt: now,
      });
    if (user.role === "technician") this.technicians.set(user.id, "unverified");
    if (verification.method === "email_code")
      this.tokens.push({
        ...verification.token,
        userId: user.id,
        consumedAt: null,
        revokedAt: null,
      });
    return user;
  }
  async findPassword(email: string) {
    this.check();
    const user = [...this.users.values()].find((u) => u.email === email);
    if (!user) return null;
    const identity = this.identities.get(user.id);
    return {
      user,
      passwordHash: identity?.provider === "password" ? identity.passwordHash : null,
      mustChangePassword: this.onboarding.has(user.id),
      temporaryPasswordExpiresAt: this.onboarding.get(user.id)?.expiresAt ?? null,
    };
  }
  async replacePasswordHash(userId: string, previous: string, next: string) {
    const identity = this.identities.get(userId);
    if (identity?.provider === "password" && identity.passwordHash === previous)
      this.identities.set(userId, { provider: "password", passwordHash: next });
  }
  async findGoogle(subject: string) {
    this.check();
    for (const [id, identity] of this.identities)
      if (identity.provider === "google" && identity.subject === subject)
        return this.users.get(id) ?? null;
    return null;
  }
  async verifyGoogleEmail(userId: string, subject: string, email: string, now: Date) {
    this.check();
    const user = this.users.get(userId),
      identity = this.identities.get(userId);
    if (
      !user ||
      user.email !== email ||
      user.accountStatus !== "active" ||
      identity?.provider !== "google" ||
      identity.subject !== subject
    )
      return null;
    user.emailVerifiedAt ??= now;
    user.updatedAt = now;
    for (const token of this.tokens)
      if (token.userId === userId && !token.revokedAt && !token.consumedAt) token.revokedAt = now;
    return user;
  }
  async issueVerification(email: string, token: TokenInput) {
    this.check();
    const user = [...this.users.values()].find((u) => u.email === email);
    if (!user || user.role === "staff" || user.emailVerifiedAt || user.accountStatus !== "active")
      return null;
    const recent = this.tokens.filter(
      (t) => t.userId === user.id && t.now.getTime() >= token.now.getTime() - 3_600_000,
    );
    const latest = recent.at(-1);
    if (recent.length >= 5 || (latest && token.now.getTime() - latest.now.getTime() < 60_000))
      return null;
    for (const t of this.tokens)
      if (t.userId === user.id && !t.consumedAt && !t.revokedAt) t.revokedAt = token.now;
    this.tokens.push({ ...token, userId: user.id, consumedAt: null, revokedAt: null });
    return user;
  }
  async consumeVerification(email: string, hash: string, now: Date) {
    this.check();
    const token = this.tokens.find((t) => t.hash === hash),
      user = token && this.users.get(token.userId);
    if (
      !token ||
      !user ||
      user.email !== email ||
      user.accountStatus !== "active" ||
      user.emailVerifiedAt ||
      token.consumedAt ||
      token.revokedAt ||
      token.expiresAt <= now
    )
      return false;
    token.consumedAt = now;
    user.emailVerifiedAt = now;
    return true;
  }
  async createSession(
    userId: string,
    hash: string,
    now: Date,
    expiresAt: Date,
    expectedPasswordHash?: string,
    passwordChangeOnly = false,
  ) {
    this.check();
    const user = this.users.get(userId);
    if (
      !user ||
      (!user.emailVerifiedAt && user.role !== "staff") ||
      user.accountStatus !== "active"
    )
      return false;
    const pending = this.onboarding.get(userId);
    if (
      Boolean(pending) !== passwordChangeOnly ||
      (pending && (pending.expiresAt <= now || expiresAt > pending.expiresAt))
    )
      return false;
    const identity = this.identities.get(userId);
    if (
      expectedPasswordHash &&
      (identity?.provider !== "password" || identity.passwordHash !== expectedPasswordHash)
    )
      return false;
    this.sessions.set(hash, {
      id: randomUUID(),
      userId,
      expiresAt,
      revoked: false,
      passwordChangeOnly,
    });
    user.lastLoginAt = now;
    return true;
  }
  async findSession(hash: string, now: Date) {
    this.check();
    const s = this.sessions.get(hash),
      user = s && this.users.get(s.userId);
    if (!s || !user || s.revoked || s.expiresAt <= now) return null;
    return {
      user,
      sessionId: s.id,
      avatarUrl: this.avatarUrls.get(user.id) ?? null,
      technicianStatus: this.technicians.get(user.id) ?? null,
      passwordChangeOnly: s.passwordChangeOnly,
      mustChangePassword: this.onboarding.has(user.id),
      temporaryPasswordExpiresAt: this.onboarding.get(user.id)?.expiresAt ?? null,
    };
  }
  async revokeSession(hash: string) {
    this.check();
    const session = this.sessions.get(hash);
    if (session) session.revoked = true;
  }
  async changeTemporaryPassword(
    userId: string,
    sessionId: string,
    previous: string,
    next: string,
    now: Date,
  ) {
    this.check();
    const user = this.users.get(userId),
      pending = this.onboarding.get(userId);
    const session = [...this.sessions.values()].find(
      (s) =>
        s.id === sessionId &&
        s.userId === userId &&
        !s.revoked &&
        s.expiresAt > now &&
        s.passwordChangeOnly,
    );
    const identity = this.identities.get(userId);
    if (
      !user ||
      user.role !== "staff" ||
      user.accountStatus !== "active" ||
      !pending ||
      pending.expiresAt <= now ||
      !session ||
      identity?.provider !== "password" ||
      identity.passwordHash !== previous
    )
      return false;
    this.identities.set(userId, { provider: "password", passwordHash: next });
    this.onboarding.delete(userId);
    for (const s of this.sessions.values()) if (s.userId === userId) s.revoked = true;
    for (const t of [...this.tokens, ...this.resetTokens])
      if (t.userId === userId && !t.consumedAt && !t.revokedAt) t.revokedAt = now;
    return true;
  }
}

export function testConfig() {
  return parseEnv({
    NODE_ENV: "test",
    PORT: "4000",
    DATABASE_URL: "postgresql://unused:unused@localhost/unused",
    APP_URL: "http://localhost:5173",
    ALLOWED_ORIGINS: "http://localhost:5173",
    SMTP_HOST: "localhost",
    SMTP_PORT: "587",
    SMTP_SECURE: "false",
    SMTP_REQUIRE_TLS: "true",
    SMTP_USER: "test-user",
    SMTP_PASS: "test-password",
    MAIL_FROM: "test@av.test",
    CSRF_SECRET: "test-only-secret-which-is-longer-than-forty-three-characters",
  });
}
