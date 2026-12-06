import { describe, expect, it } from "vitest";
import { OAuthTransactions } from "../src/modules/auth/oauth-transactions.js";
import { WindowLimiter } from "../src/middleware/rateLimit.js";
import { parseEnv } from "../src/config/env.js";
import { testConfig } from "./helpers.js";
import { createPasswordService } from "../src/modules/auth/password.service.js";
import { secureDatabaseUrl } from "../src/config/database-url.js";

describe("security primitives and configuration", () => {
  it("requires full TLS verification for remote databases without connecting", () => {
    const url = new URL(
      secureDatabaseUrl(
        "postgresql://test:secret@database.invalid/app?sslmode=no-verify&ssl=false&uselibpqcompat=true",
      ),
    );
    expect(url.searchParams.get("sslmode")).toBe("verify-full");
    expect(url.searchParams.has("ssl")).toBe(false);
    expect(url.searchParams.has("uselibpqcompat")).toBe(false);
  });
  it("expires and consumes OAuth transactions once", () => {
    let now = 0;
    const transactions = new OAuthTransactions(() => now);
    const first = transactions.start({ intent: "register", role: "technician" });
    expect(transactions.consume(first.state, first.binding).intent).toEqual({
      intent: "register",
      role: "technician",
    });
    expect(() => transactions.consume(first.state, first.binding)).toThrow();
    const second = transactions.start({ intent: "login" });
    now = 600_001;
    expect(() => transactions.consume(second.state, second.binding)).toThrow();
  });
  it("bounds limiter memory and recovers when windows expire", () => {
    let now = 0;
    const limiter = new WindowLimiter(1, () => now);
    limiter.take("one", 1, 1000);
    expect(() => limiter.take("one", 1, 1000)).toThrow();
    expect(() => limiter.take("two", 1, 1000)).toThrow();
    now = 1001;
    expect(() => limiter.take("two", 1, 1000)).not.toThrow();
  });
  it("parses false as false and rejects partial Google configuration", () => {
    const config = testConfig();
    expect(config.SMTP_SECURE).toBe(false);
    expect(config.SMTP_REQUIRE_TLS).toBe(true);
    const env = Object.fromEntries(
      Object.entries(config)
        .filter(([key]) => key !== "origins")
        .map(([key, value]) => [key, String(value)]),
    );
    expect(() => parseEnv({ ...env, GOOGLE_CLIENT_ID: "configured-client" })).toThrow("all three");
    expect(() => parseEnv({ ...env, SMTP_REQUIRE_TLS: "false" })).toThrow("TLS");
    expect(() => parseEnv({ ...env, NODE_ENV: "production" })).toThrow("HTTPS");
    expect(() => parseEnv({ ...env, CSRF_SECRET: "short" })).toThrow("CSRF_SECRET");
    expect(() => parseEnv({ ...env, ALLOWED_ORIGINS: "*" })).toThrow();
  });
  it("uses salted Argon2 hashes and performs dummy verification for missing identities", async () => {
    const passwords = await createPasswordService(),
      secret = "long example password for hashing";
    const a = await passwords.hash(secret),
      b = await passwords.hash(secret);
    expect(a).not.toBe(b);
    expect(await passwords.verify(a, secret)).toBe(true);
    expect(await passwords.verify(a, "wrong")).toBe(false);
    expect(await passwords.verify(null, secret)).toBe(false);
    expect(passwords.needsRehash(a)).toBe(false);
  });
});
