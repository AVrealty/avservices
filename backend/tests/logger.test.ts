import { afterEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { logError } from "../src/utils/logger.js";
import { createApp } from "../src/app.js";
import { AuthService } from "../src/modules/auth/auth.service.js";
import { MemoryRepository, testConfig } from "./helpers.js";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("environment-specific diagnostics", () => {
  it("logs error codes, stack frames, and nested causes in development", () => {
    const output = vi.spyOn(console, "error").mockImplementation(() => {});
    const databaseError = Object.assign(new Error("relation users does not exist"), {
      code: "42P01",
    });
    logError("Request failed", new Error("Database request failed", { cause: databaseError }), {
      environment: "development",
      requestId: "test-request",
      method: "POST",
      path: "/auth/login",
    });
    expect(output).toHaveBeenCalledWith(
      "Request failed [request test-request]",
      expect.objectContaining({
        message: "Database request failed",
        method: "POST",
        path: "/auth/login",
        stack: expect.stringContaining("at "),
        cause: expect.objectContaining({ message: "relation users does not exist", code: "42P01" }),
      }),
    );
  });

  it("redacts credentials, database URLs, SQL parameters, and auth URL values", () => {
    const output = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("CSRF_SECRET", "test-private-secret-value");
    const error = new Error(
      "Failed query: insert into users values ($1)\nparams: private-password,AB2CD3EF",
    );
    error.cause = Object.assign(
      new Error(
        "Database connection postgresql://user:private-password@database.invalid/app?sslmode=require failed; token=private-token; secret test-private-secret-value",
      ),
      {
        config: { authorization: "Bearer private-token" },
      },
    );
    logError("Request failed", error, {
      environment: "development",
      path: "/auth/google/callback?code=private-code&state=private-state",
    });
    const logged = JSON.stringify(output.mock.calls);
    for (const secret of [
      "private-password",
      "AB2CD3EF",
      "private-token",
      "private-code",
      "private-state",
      "test-private-secret-value",
      "postgresql://user",
    ]) {
      expect(logged).not.toContain(secret);
    }
    expect(logged).toContain("[REDACTED]");
    expect(logged).not.toContain('"config"');
  });

  it("keeps production logs concise even when errors contain sensitive details", () => {
    const output = vi.spyOn(console, "error").mockImplementation(() => {});
    logError("Request failed", new Error("private provider details"), {
      environment: "production",
      requestId: "test-request",
    });
    expect(output).toHaveBeenCalledExactlyOnceWith("Request failed [request test-request]");
  });

  it("retains the original SMTP failure in development while leaving registration recoverable", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const output = vi.spyOn(console, "error").mockImplementation(() => {});
    const config = testConfig();
    const repo = new MemoryRepository();
    const smtpError = Object.assign(new Error("SMTP authentication failed"), {
      code: "EAUTH",
      responseCode: 535,
    });
    const auth = new AuthService(
      repo,
      {
        hash: vi.fn().mockResolvedValue("test-password-hash"),
        verify: vi.fn(),
        needsRehash: vi.fn(),
      },
      {
        sendVerification: vi.fn().mockRejectedValue(smtpError),
        sendPasswordReset: vi.fn(),
        sendStaffCredentials: vi.fn(),
      },
      config.CSRF_SECRET,
    );
    await auth.register({
      fullName: "Example User",
      email: "user@av.test",
      password: "long test password",
      role: "customer",
    });
    expect(repo.users.size).toBe(1);
    expect(output.mock.calls[0][1]).toMatchObject({
      message: "SMTP authentication failed",
      code: "EAUTH",
      responseCode: 535,
    });
  });

  it("logs the underlying Google failure even when the callback redirects safely", async () => {
    const output = vi.spyOn(console, "error").mockImplementation(() => {});
    const config = { ...testConfig(), NODE_ENV: "development" as const };
    const auth = new AuthService(
      new MemoryRepository(),
      { hash: vi.fn(), verify: vi.fn(), needsRehash: vi.fn() },
      { sendVerification: vi.fn(), sendPasswordReset: vi.fn(), sendStaffCredentials: vi.fn() },
      config.CSRF_SECRET,
    );
    const provider = {
      authorizationUrl: (state: string) => `https://accounts.google.com/?state=${state}`,
      exchange: vi.fn().mockRejectedValue(new Error("redirect_uri_mismatch")),
    };
    const app = createApp(config, auth, provider);
    const start = await request(app)
      .post("/api/v1/auth/google/start")
      .set("Origin", config.APP_URL)
      .send({ intent: "login" });
    const state = new URL(start.body.url).searchParams.get("state");
    const cookie = start.headers["set-cookie"][0].split(";")[0];
    const callback = await request(app)
      .get("/api/v1/auth/google/callback")
      .query({ state, code: "test-authorization-code" })
      .set("Cookie", cookie);
    expect(callback.status).toBe(303);
    expect(callback.headers.location).toContain("outcome=google_provider_error");
    expect(callback.headers.location).not.toContain("redirect_uri_mismatch");
    expect(output.mock.calls[0][1]).toMatchObject({ cause: { message: "redirect_uri_mismatch" } });
  });

  it("shows diagnostic causes in the development console while keeping the API response safe", async () => {
    const output = vi.spyOn(console, "error").mockImplementation(() => {});
    const config = { ...testConfig(), NODE_ENV: "development" as const };
    const repo = new MemoryRepository();
    repo.fail = true;
    const auth = new AuthService(
      repo,
      { hash: vi.fn(), verify: vi.fn(), needsRehash: vi.fn() },
      { sendVerification: vi.fn(), sendPasswordReset: vi.fn(), sendStaffCredentials: vi.fn() },
      config.CSRF_SECRET,
    );
    const response = await request(createApp(config, auth, null))
      .get("/api/v1/auth/me")
      .set("Cookie", `av_session_dev=${"t".repeat(43)}`);
    expect(response.status).toBe(503);
    expect(output.mock.calls[0][1]).toMatchObject({
      message: "simulated database outage",
      path: "/api/v1/auth/me",
    });
    expect(JSON.stringify(response.body)).not.toContain("simulated database outage");
    expect(response.body.error.code).toBe("SERVICE_UNAVAILABLE");
  });

  it.each([undefined, "av_session_dev=invalid", `av_session_dev=${"t".repeat(43)}`])(
    "keeps signed-out session checks quiet while returning 401 (%s)",
    async (cookie) => {
      const output = vi.spyOn(console, "error").mockImplementation(() => {});
      const config = { ...testConfig(), NODE_ENV: "development" as const };
      const auth = new AuthService(
        new MemoryRepository(),
        { hash: vi.fn(), verify: vi.fn(), needsRehash: vi.fn() },
        { sendVerification: vi.fn(), sendPasswordReset: vi.fn(), sendStaffCredentials: vi.fn() },
        config.CSRF_SECRET,
      );
      const check = request(createApp(config, auth, null)).get("/api/v1/auth/me");
      if (cookie) check.set("Cookie", cookie);
      const response = await check;
      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe("UNAUTHENTICATED");
      expect(output).not.toHaveBeenCalled();
      const protectedResponse = await request(createApp(config, auth, null)).get(
        "/api/v1/staff/dashboard",
      );
      expect(protectedResponse.status).toBe(401);
      expect(output).toHaveBeenCalledWith(
        expect.stringContaining("API request failed"),
        expect.objectContaining({ path: "/api/v1/staff/dashboard", code: "UNAUTHENTICATED" }),
      );
    },
  );
});
