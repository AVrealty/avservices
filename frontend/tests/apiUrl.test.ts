import { afterEach, describe, expect, it, vi } from "vitest";
import { apiUrl } from "../src/config/api";
import { api } from "../src/services/auth";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("API environment configuration", () => {
  it("supports same-origin requests when no base is set", () => {
    vi.stubEnv("VITE_API_URL", "");
    expect(apiUrl("/auth/me")).toBe("/api/v1/auth/me");
  });

  it("uses the configured backend for requests and preserves credentials", async () => {
    vi.stubEnv("VITE_API_URL", "https://api.example.test/api/v1/");
    const fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ user: null }),
    });
    vi.stubGlobal("fetch", fetch);
    await api("/auth/me");
    expect(fetch).toHaveBeenCalledWith(
      "https://api.example.test/api/v1/auth/me",
      expect.objectContaining({ credentials: "include" }),
    );
    expect(apiUrl("/payments/payment-id/invoice?download=1")).toBe(
      "https://api.example.test/api/v1/payments/payment-id/invoice?download=1",
    );
  });
});
