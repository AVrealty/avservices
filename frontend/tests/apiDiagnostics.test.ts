import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/services/auth";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("API development diagnostics", () => {
  it("prints HTTP status, API code, message and request ID as plain development log fields", async () => {
    vi.stubEnv("DEV", true);
    vi.stubEnv("MODE", "development");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
        headers: new Headers({ "X-Request-ID": "diagnostic-request" }),
        json: async () => ({
          error: {
            code: "SERVICE_UNAVAILABLE",
            message: "The service is temporarily unavailable. Please try again.",
          },
        }),
      }),
    );
    const output = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(api("/staff/requests?cursor=private-cursor")).rejects.toMatchObject({
      status: 503,
      code: "SERVICE_UNAVAILABLE",
      requestId: "diagnostic-request",
    });
    expect(output).toHaveBeenCalledWith(
      "API request failed",
      {
        method: "GET",
        path: "/staff/requests",
        status: 503,
        code: "SERVICE_UNAVAILABLE",
        message: "The service is temporarily unavailable. Please try again.",
        requestId: "diagnostic-request",
      },
      expect.any(Error),
    );
    expect(JSON.stringify(output.mock.calls)).not.toContain("private-cursor");
  });

  it("distinguishes authentication failures from database or network failures", async () => {
    vi.stubEnv("DEV", true);
    vi.stubEnv("MODE", "development");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ error: { code: "UNAUTHENTICATED", message: "Please log in." } }),
      }),
    );
    const output = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(api("/staff/requests")).rejects.toMatchObject({
      status: 401,
      code: "UNAUTHENTICATED",
    });
    expect(output.mock.calls[0][1]).toMatchObject({
      status: 401,
      code: "UNAUTHENTICATED",
      message: "Please log in.",
    });
  });

  it("does not log an expected signed-out session check as an error", async () => {
    vi.stubEnv("DEV", true);
    vi.stubEnv("MODE", "development");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({
          error: { code: "UNAUTHENTICATED", message: "Your session has expired. Please log in." },
        }),
      }),
    );
    const output = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(api("/auth/me")).rejects.toMatchObject({
      status: 401,
      code: "UNAUTHENTICATED",
    });
    expect(output).not.toHaveBeenCalled();
  });

  it("still logs database failures during session checks", async () => {
    vi.stubEnv("DEV", true);
    vi.stubEnv("MODE", "development");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
        json: async () => ({
          error: { code: "SERVICE_UNAVAILABLE", message: "Please try again." },
        }),
      }),
    );
    const output = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(api("/auth/me")).rejects.toMatchObject({ status: 503 });
    expect(output.mock.calls[0][1]).toMatchObject({ path: "/auth/me", status: 503 });
  });
  it("logs the original network failure in development without request credentials", async () => {
    vi.stubEnv("DEV", true);
    vi.stubEnv("MODE", "development");
    const failure = new TypeError("Failed to fetch");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(failure));
    const output = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(
      api("/auth/login?token=private-query", {
        body: { password: "private-password" },
        csrfToken: "private-csrf",
      }),
    ).rejects.toMatchObject({ code: "NETWORK_ERROR" });
    expect(output).toHaveBeenCalledWith(
      "API request failed",
      { method: "POST", path: "/auth/login" },
      failure,
    );
    const logged = JSON.stringify(output.mock.calls);
    for (const secret of ["private-query", "private-password", "private-csrf"])
      expect(logged).not.toContain(secret);
  });

  it("does not print development diagnostics in production", async () => {
    vi.stubEnv("DEV", false);
    vi.stubEnv("MODE", "production");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const output = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(api("/auth/me")).rejects.toMatchObject({ code: "NETWORK_ERROR" });
    expect(output).not.toHaveBeenCalled();
  });
});
