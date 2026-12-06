import { createHash } from "node:crypto";
import { AppError } from "../../middleware/errors.js";
import { digest, equalSecret, randomToken } from "./crypto.js";

type Intent = { intent: "login" } | { intent: "register"; role: "customer" | "technician" };
type Transaction = {
  intent: Intent;
  nonce: string;
  verifier: string;
  binding: string;
  expires: number;
};
export class OAuthTransactions {
  private pending = new Map<string, Transaction>();
  constructor(private now = () => Date.now()) {}
  start(intent: Intent) {
    const now = this.now();
    for (const [key, value] of this.pending) if (value.expires <= now) this.pending.delete(key);
    if (this.pending.size >= 1000)
      throw new AppError(503, "OAUTH_BUSY", "Google sign-in is busy. Please try again shortly.");
    const state = randomToken(),
      binding = randomToken(),
      nonce = randomToken(),
      verifier = randomToken();
    this.pending.set(digest(state), {
      intent,
      nonce,
      verifier,
      binding: digest(binding),
      expires: now + 600_000,
    });
    return {
      state,
      binding,
      nonce,
      challenge: createHash("sha256").update(verifier).digest("base64url"),
    };
  }
  consume(state: string, binding?: string) {
    if (!/^[A-Za-z0-9_-]{43}$/.test(state))
      throw new AppError(400, "INVALID_OAUTH_STATE", "Restart Google sign-in.");
    const key = digest(state),
      value = this.pending.get(key);
    this.pending.delete(key); // Replays fail even after provider errors.
    if (
      !value ||
      value.expires <= this.now() ||
      !binding ||
      !equalSecret(value.binding, digest(binding))
    )
      throw new AppError(400, "INVALID_OAUTH_STATE", "Restart Google sign-in.");
    return value;
  }
}
