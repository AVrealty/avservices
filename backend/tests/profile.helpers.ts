import { randomUUID } from "node:crypto";
import type { Principal } from "../src/modules/auth/auth.types.js";
import { AppError } from "../src/middleware/errors.js";
import type {
  ProfileRepository,
  ProfileUpdate,
  MediaAsset,
} from "../src/modules/users/profile.types.js";
import type { UploadedAvatar } from "../src/services/media/media.types.js";
import { avatarUrl } from "../src/services/media/cloudinary.service.js";
import type {
  AccountsRepository,
  AccountFilters,
  AccountDetail,
} from "../src/modules/admin/accounts.types.js";
import { MemoryRepository } from "./helpers.js";
import { checkAccountTarget } from "../src/modules/admin/account-mutation.policy.js";

export class MemoryProfileRepository implements ProfileRepository {
  assets = new Map<string, MediaAsset>();
  failAttach = false;
  constructor(public auth: MemoryRepository) {}
  private check(principal: Principal, now: Date) {
    const user = this.auth.users.get(principal.user.id);
    if (
      !user ||
      user.accountStatus !== "active" ||
      (!user.emailVerifiedAt && user.role !== "staff")
    )
      throw new AppError(403, "ACCOUNT_UNAVAILABLE", "Account unavailable");
    const session = [...this.auth.sessions.values()].find(
      (s) =>
        s.id === principal.sessionId &&
        s.userId === user.id &&
        !s.revoked &&
        s.expiresAt > now &&
        !s.passwordChangeOnly,
    );
    if (!session) throw new AppError(401, "UNAUTHENTICATED", "Log in again");
    if (this.auth.onboarding.has(user.id))
      throw new AppError(403, "PASSWORD_CHANGE_REQUIRED", "Change password");
    return user;
  }
  async get(userId: string) {
    const user = this.auth.users.get(userId);
    return user
      ? {
          user,
          technicianStatus: this.auth.technicians.get(userId) ?? null,
          avatar: user.avatarAssetId ? (this.assets.get(user.avatarAssetId) ?? null) : null,
        }
      : null;
  }
  async update(principal: Principal, input: ProfileUpdate, now: Date) {
    const user = this.check(principal, now);
    Object.assign(user, input, { updatedAt: now });
  }
  async replaceAvatar(principal: Principal, image: UploadedAvatar | null, now: Date) {
    const user = this.check(principal, now);
    if (this.failAttach) throw new Error("Database write failed");
    const old = user.avatarAssetId ? (this.assets.get(user.avatarAssetId) ?? null) : null;
    if (image) {
      const asset: MediaAsset = {
        id: randomUUID(),
        uploadedBy: user.id,
        ...image,
        resourceType: "image",
        deliveryType: "upload",
        status: "ready",
        createdAt: now,
        deletedAt: null,
      };
      this.assets.set(asset.id, asset);
      user.avatarAssetId = asset.id;
      this.auth.avatarUrls.set(user.id, avatarUrl("test-cloud", image.publicId)!);
    } else {
      user.avatarAssetId = null;
      this.auth.avatarUrls.delete(user.id);
    }
    if (
      old &&
      old.uploadedBy === user.id &&
      ![...this.auth.users.values()].some((u) => u.avatarAssetId === old.id)
    ) {
      old.status = "pending_deletion";
      return old;
    }
    return null;
  }
  async pendingDeletion() {
    return [...this.assets.values()]
      .filter(
        (asset) =>
          asset.status === "pending_deletion" &&
          ![...this.auth.users.values()].some((u) => u.avatarAssetId === asset.id),
      )
      .slice(0, 100);
  }
  async markDeleted(id: string, now: Date) {
    const asset = this.assets.get(id);
    if (asset?.status === "pending_deletion") {
      asset.status = "deleted";
      asset.deletedAt = now;
    }
  }
}
export class MemoryAccountsRepository implements AccountsRepository {
  constructor(private profiles: MemoryProfileRepository) {}
  async setStatus(
    principal: Principal,
    id: string,
    status: "active" | "suspended" | "deactivated",
    email: string,
    now: Date,
  ) {
    const auth = this.profiles.auth;
    const actor = auth.users.get(principal.user.id);
    if (!actor || actor.role !== "admin" || actor.accountStatus !== "active")
      throw new AppError(403, "FORBIDDEN", "Admin access is required.");
    const session = [...auth.sessions.values()].find((s) => s.id === principal.sessionId);
    if (!session || session.revoked || session.expiresAt <= now || session.passwordChangeOnly)
      throw new AppError(401, "UNAUTHENTICATED", "Please log in again.");
    if (auth.onboarding.has(actor.id))
      throw new AppError(403, "PASSWORD_CHANGE_REQUIRED", "Change your password.");
    const target = auth.users.get(id);
    checkAccountTarget(actor.id, target, email, "status");
    if (target!.accountStatus === status) return;
    target!.accountStatus = status;
    target!.updatedAt = now;
    for (const session of auth.sessions.values()) if (session.userId === id) session.revoked = true;
    for (const token of [...auth.tokens, ...auth.resetTokens])
      if (token.userId === id) token.revokedAt = now;
  }
  async remove(principal: Principal, id: string, email: string, now: Date) {
    const auth = this.profiles.auth;
    const actor = auth.users.get(principal.user.id);
    if (
      !actor ||
      actor.role !== "admin" ||
      actor.accountStatus !== "active" ||
      !actor.emailVerifiedAt
    )
      throw new AppError(403, "FORBIDDEN", "Admin access is required.");
    const session = [...auth.sessions.values()].find((s) => s.id === principal.sessionId);
    if (!session || session.revoked || session.expiresAt <= now || session.passwordChangeOnly)
      throw new AppError(401, "UNAUTHENTICATED", "Please log in again.");
    if (auth.onboarding.has(actor.id))
      throw new AppError(403, "PASSWORD_CHANGE_REQUIRED", "Change your password.");
    checkAccountTarget(actor.id, auth.users.get(id), email);
    const assets = [...this.profiles.assets.values()].filter((a) => a.uploadedBy === id);
    if (
      assets.some((a) => a.resourceType !== "image" || a.deliveryType !== "upload") ||
      [...auth.users.values()].some(
        (u) => u.id !== id && assets.some((a) => a.id === u.avatarAssetId),
      )
    )
      throw new AppError(
        409,
        "ACCOUNT_HAS_DEPENDENCIES",
        "Review related records before deletion.",
      );
    const pending = assets.filter((a) => a.status !== "deleted");
    for (const asset of assets) {
      asset.uploadedBy = null;
      if (asset.status !== "deleted") asset.status = "pending_deletion";
    }
    for (const user of auth.users.values()) if (user.createdBy === id) user.createdBy = null;
    for (const [key, value] of auth.sessions) if (value.userId === id) auth.sessions.delete(key);
    auth.tokens = auth.tokens.filter((t) => t.userId !== id);
    auth.resetTokens = auth.resetTokens.filter((t) => t.userId !== id);
    auth.identities.delete(id);
    auth.technicians.delete(id);
    auth.onboarding.delete(id);
    auth.avatarUrls.delete(id);
    auth.users.delete(id);
    return pending;
  }
  async summary() {
    const users = [...this.profiles.auth.users.values()];
    return {
      staff: users.filter((u) => u.role === "staff").length,
      total: users.length,
      active: users.filter((u) => u.accountStatus === "active").length,
      suspended: users.filter((u) => u.accountStatus === "suspended").length,
    };
  }
  async get(id: string): Promise<AccountDetail | null> {
    const record = await this.profiles.get(id);
    if (!record) return null;
    const { user, technicianStatus, avatar } = record;
    return {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      role: user.role,
      accountStatus: user.accountStatus,
      createdAt: user.createdAt,
      lastLoginAt: user.lastLoginAt,
      emailVerifiedAt: user.emailVerifiedAt,
      createdBy: user.createdBy,
      technicianStatus,
      mustChangePassword: this.profiles.auth.onboarding.has(id),
      avatarPublicId: avatar?.publicId ?? null,
      avatarStatus: avatar?.status ?? null,
      avatarResourceType: avatar?.resourceType ?? null,
      avatarDeliveryType: avatar?.deliveryType ?? null,
    };
  }
  async list(filters: AccountFilters) {
    const users = [...this.profiles.auth.users.values()]
      .filter(
        (u) =>
          (!filters.role || u.role === filters.role) &&
          (!filters.status || u.accountStatus === filters.status) &&
          (!filters.search ||
            `${u.fullName} ${u.email}`.toLowerCase().includes(filters.search.toLowerCase())),
      )
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id));
    return Promise.all(
      users
        .slice((filters.page - 1) * 20, (filters.page - 1) * 20 + 21)
        .map(async (u) => (await this.get(u.id))!),
    );
  }
}
