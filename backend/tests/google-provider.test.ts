import { beforeEach, describe, expect, it, vi } from "vitest";
import { testConfig } from "./helpers.js";

const mocks = vi.hoisted(() => ({
  getToken: vi.fn(),
  verifyIdToken: vi.fn(),
  generateAuthUrl: vi.fn(),
}));
vi.mock("google-auth-library", () => ({
  CodeChallengeMethod: { S256: "S256" },
  OAuth2Client: class {
    getToken = mocks.getToken;
    verifyIdToken = mocks.verifyIdToken;
    generateAuthUrl = mocks.generateAuthUrl;
  },
}));
import { createGoogleProvider } from "../src/services/oauth/google.provider.js";

const config = {
  ...testConfig(),
  GOOGLE_CLIENT_ID: "google-client",
  GOOGLE_CLIENT_SECRET: "test-only-secret",
  GOOGLE_REDIRECT_URI: "http://localhost:4000/api/v1/auth/google/callback",
};
const valid = {
  sub: "stable-google-subject",
  email: "user@av.test",
  name: "Example User",
  email_verified: true,
  nonce: "expected-nonce",
  azp: "google-client",
};
beforeEach(() => {
  vi.resetAllMocks();
  mocks.getToken.mockResolvedValue({ tokens: { id_token: "opaque-test-id-token" } });
  mocks.verifyIdToken.mockResolvedValue({ getPayload: () => valid });
});
describe("Google OIDC adapter", () => {
  it("delegates signature/audience validation and requires nonce before accepting identity", async () => {
    const provider = createGoogleProvider(config)!;
    expect(await provider.exchange("code", "verifier", "expected-nonce")).toEqual({
      subject: valid.sub,
      email: valid.email,
      fullName: valid.name,
    });
    expect(mocks.verifyIdToken).toHaveBeenCalledWith({
      idToken: "opaque-test-id-token",
      audience: "google-client",
    });
    expect(mocks.getToken).toHaveBeenCalledWith({
      code: "code",
      codeVerifier: "verifier",
      redirect_uri: config.GOOGLE_REDIRECT_URI,
    });
  });
  it.each([
    { nonce: "wrong" },
    { email_verified: false },
    { azp: "other-client" },
    { sub: "" },
    { email: "invalid" },
    { name: "" },
  ])("rejects invalid claims %j", async (override) => {
    mocks.verifyIdToken.mockResolvedValue({ getPayload: () => ({ ...valid, ...override }) });
    await expect(
      createGoogleProvider(config)!.exchange("code", "verifier", "expected-nonce"),
    ).rejects.toThrow();
  });
  it("propagates cryptographic verification failure and missing ID tokens", async () => {
    mocks.verifyIdToken.mockRejectedValue(new Error("invalid signature/issuer/expiry"));
    await expect(
      createGoogleProvider(config)!.exchange("code", "verifier", "expected-nonce"),
    ).rejects.toThrow();
    mocks.getToken.mockResolvedValue({ tokens: {} });
    await expect(
      createGoogleProvider(config)!.exchange("code", "verifier", "expected-nonce"),
    ).rejects.toThrow("Missing");
  });
});
