import type { Principal } from "../auth/auth.types.js";
import type {
  AccountsRepository,
  AccountDetail,
  AccountFilters,
  AccountStatus,
} from "./accounts.types.js";
import type { ImageService } from "../../services/media/media.types.js";
import { assertAdmin } from "./staff.service.js";
import { AppError } from "../../middleware/errors.js";
import type { MediaAsset } from "../users/profile.types.js";
import { checkAccountTarget } from "./account-mutation.policy.js";

export class AccountsService {
  constructor(
    private repo: AccountsRepository,
    private images: ImageService,
    private cleanupImages: (assets: MediaAsset[]) => Promise<void>,
  ) {}
  private serialize(account: AccountDetail) {
    const { avatarPublicId, avatarStatus, avatarResourceType, avatarDeliveryType, ...safe } =
      account;
    return {
      ...safe,
      avatarUrl:
        avatarStatus === "ready" &&
        avatarResourceType === "image" &&
        avatarDeliveryType === "upload"
          ? this.images.url(avatarPublicId!)
          : null,
      emailVerificationRequired: account.role !== "staff",
    };
  }
  async summary(principal: Principal) {
    assertAdmin(principal);
    return this.repo.summary();
  }
  async list(principal: Principal, filters: AccountFilters) {
    assertAdmin(principal);
    const rows = await this.repo.list({
      ...filters,
      status: filters.status ?? (filters.includeInactive ? undefined : "active"),
    });
    return {
      accounts: rows.slice(0, 20).map((account) => this.serialize(account)),
      page: filters.page,
      hasMore: rows.length > 20,
    };
  }
  async get(principal: Principal, id: string) {
    assertAdmin(principal);
    const account = await this.repo.get(id);
    if (!account) throw new AppError(404, "ACCOUNT_NOT_FOUND", "This account is not available.");
    return this.serialize(account);
  }
  async remove(principal: Principal, id: string, confirmationEmail: string) {
    assertAdmin(principal);
    if (id === principal.user.id)
      checkAccountTarget(principal.user.id, principal.user, confirmationEmail);
    const assets = await this.repo.remove(principal, id, confirmationEmail, new Date());
    // Cleanup is retryable from pending media metadata; never undo a committed account deletion.
    void this.cleanupImages(assets).catch(() => {
      console.error("Deleted-account media cleanup deferred; retry with media:cleanup.");
    });
    console.info("Admin deleted account", { actorId: principal.user.id, accountId: id });
    return { message: "The account has been permanently deleted." };
  }
  async setStatus(principal: Principal, id: string, status: AccountStatus, email: string) {
    assertAdmin(principal);
    await this.repo.setStatus(principal, id, status, email, new Date());
    console.info("Admin changed account status", {
      actorId: principal.user.id,
      accountId: id,
      status,
    });
    return {
      account: await this.get(principal, id),
      message:
        status === "active"
          ? "The account is active again. The user must log in to continue."
          : status === "suspended"
            ? "The account has been suspended. Sign-in access has been revoked."
            : "The account has been deactivated. Sign-in access has been revoked.",
    };
  }
}
