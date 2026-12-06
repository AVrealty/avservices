import argon2 from "argon2";
import { randomToken } from "./crypto.js";
import { AppError } from "../../middleware/errors.js";
import type { PasswordService } from "./auth.types.js";

const options = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;
export async function createPasswordService(): Promise<PasswordService> {
  const dummyHash = await argon2.hash(randomToken(), options);
  let running = 0;
  async function bounded<T>(fn: () => Promise<T>): Promise<T> {
    if (running >= 4)
      throw new AppError(503, "AUTH_BUSY", "Sign-in is busy. Please try again shortly.", 2);
    running++;
    try {
      return await fn();
    } finally {
      running--;
    }
  }
  return {
    needsRehash: (hash) => argon2.needsRehash(hash, options),
    hash: (password) => bounded(() => argon2.hash(password, options)),
    verify: (hash, password) =>
      bounded(async () => {
        // Also perform real hash work for unknown or Google-only accounts.
        const valid = await argon2.verify(hash ?? dummyHash, password);
        return hash !== null && valid;
      }),
  };
}
