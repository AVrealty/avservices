import { AppError } from "./errors.js";

// Bounded, process-local counters. Shared storage is required before multi-instance deployment.
export class WindowLimiter {
  private entries = new Map<string, { count: number; until: number }>();
  constructor(
    private maxKeys = 20_000,
    private now = () => Date.now(),
  ) {}
  take(key: string, limit: number, windowMs: number) {
    const now = this.now();
    let entry = this.entries.get(key);
    if (!entry || entry.until <= now) {
      if (this.entries.size >= this.maxKeys) {
        for (const [id, value] of this.entries) if (value.until <= now) this.entries.delete(id);
        if (!this.entries.has(key) && this.entries.size >= this.maxKeys)
          throw new AppError(429, "RATE_LIMITED", "Please try again later.", 60);
      }
      entry = { count: 0, until: now + windowMs };
      this.entries.set(key, entry);
    }
    if (entry.count >= limit)
      throw new AppError(
        429,
        "RATE_LIMITED",
        "Too many attempts. Please try again later.",
        Math.max(1, Math.ceil((entry.until - now) / 1000)),
      );
    entry.count += 1;
  }
}
