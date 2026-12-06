import { randomUUID } from "node:crypto";
import { AppError } from "../src/middleware/errors.js";
import type {
  StaffAccount,
  StaffRepository,
  StaffInput,
  StaffCredential,
} from "../src/modules/admin/staff.types.js";
import type { User } from "../src/modules/auth/auth.types.js";
import { MemoryRepository } from "./helpers.js";

export class MemoryStaffRepository implements StaffRepository {
  constructor(private auth: MemoryRepository) {}
  private async creator(id: string) {
    const creator = this.auth.users.get(id);
    if (
      !creator ||
      creator.role !== "admin" ||
      creator.accountStatus !== "active" ||
      !creator.emailVerifiedAt ||
      this.auth.onboarding.has(id)
    )
      throw new AppError(403, "FORBIDDEN", "Admin access is required.");
    await this.auth.findPassword(creator.email);
  }
  private safe(user: User): StaffAccount {
    return {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      accountStatus: user.accountStatus,
      createdAt: user.createdAt,
      mustChangePassword: this.auth.onboarding.has(user.id),
      temporaryPasswordExpiresAt: this.auth.onboarding.get(user.id)?.expiresAt ?? null,
    };
  }
  async create(creatorId: string, input: StaffInput, credential: StaffCredential) {
    await this.creator(creatorId);
    if ([...this.auth.users.values()].some((u) => u.email === input.email)) return null;
    const user: User = {
      id: randomUUID(),
      fullName: input.fullName,
      email: input.email,
      phone: input.phone ?? null,
      secondaryPhone: null,
      role: "staff",
      accountStatus: "active",
      avatarAssetId: null,
      emailVerifiedAt: null,
      createdBy: creatorId,
      createdAt: credential.now,
      updatedAt: credential.now,
      lastLoginAt: null,
    };
    this.auth.users.set(user.id, user);
    this.auth.identities.set(user.id, {
      provider: "password",
      passwordHash: credential.passwordHash,
    });
    this.auth.onboarding.set(user.id, {
      expiresAt: credential.expiresAt,
      updatedAt: credential.now,
    });
    return this.safe(user);
  }
  async resend(creatorId: string, staffId: string, credential: StaffCredential) {
    await this.creator(creatorId);
    const user = this.auth.users.get(staffId),
      pending = this.auth.onboarding.get(staffId);
    if (!user || user.role !== "staff" || user.accountStatus !== "active")
      throw new AppError(409, "STAFF_UNAVAILABLE", "Staff unavailable");
    if (!pending) throw new AppError(409, "ONBOARDING_COMPLETE", "Already completed");
    if (credential.now.getTime() - pending.updatedAt.getTime() < 60_000)
      throw new AppError(429, "RATE_LIMITED", "Wait 60 seconds");
    this.auth.identities.set(staffId, {
      provider: "password",
      passwordHash: credential.passwordHash,
    });
    this.auth.onboarding.set(staffId, {
      expiresAt: credential.expiresAt,
      updatedAt: credential.now,
    });
    for (const s of this.auth.sessions.values()) if (s.userId === staffId) s.revoked = true;
    for (const t of [...this.auth.tokens, ...this.auth.resetTokens])
      if (t.userId === staffId && !t.consumedAt && !t.revokedAt) t.revokedAt = credential.now;
    return this.safe(user);
  }
  async list(page: number) {
    return [...this.auth.users.values()]
      .filter((u) => u.role === "staff")
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id))
      .slice((page - 1) * 20, (page - 1) * 20 + 21)
      .map((u) => this.safe(u));
  }
}
