import type { Principal } from "../auth/auth.types.js";
import type { ImageService } from "../../services/media/media.types.js";
import type {
  ProfileRepository,
  ProfileRecord,
  ProfileUpdate,
  MediaAsset,
} from "./profile.types.js";
import { safeUser } from "./users.serializer.js";
import { AppError } from "../../middleware/errors.js";
import { validateAvatar } from "../../services/media/avatar.validation.js";
import { logError } from "../../utils/logger.js";

export class ProfileService {
  constructor(
    private repo: ProfileRepository,
    private images: ImageService,
    private now = () => new Date(),
  ) {}
  private serialize(record: ProfileRecord) {
    return safeUser({
      user: record.user,
      technicianStatus: record.technicianStatus,
      sessionId: "",
      avatarUrl:
        record.avatar?.status === "ready" &&
        record.avatar.resourceType === "image" &&
        record.avatar.deliveryType === "upload"
          ? this.images.url(record.avatar.publicId)
          : null,
    });
  }
  async get(principal: Principal) {
    const record = await this.repo.get(principal.user.id);
    if (!record) throw new AppError(404, "ACCOUNT_NOT_FOUND", "Your account is not available.");
    return this.serialize(record);
  }
  async update(principal: Principal, input: ProfileUpdate) {
    await this.repo.update(principal, input, this.now());
    return this.get(principal);
  }
  private async retire(asset: MediaAsset | null) {
    if (!asset) return;
    try {
      await this.images.destroy(asset.publicId);
      await this.repo.markDeleted(asset.id, this.now());
    } catch {
      logError(
        "Profile image cleanup deferred",
        new Error(`Asset ${asset.id} remains pending_deletion for retry`),
      );
    }
  }
  async upload(principal: Principal, bytes: unknown, mimeType: string) {
    validateAvatar(bytes, mimeType);
    const image = await this.images.upload(principal.user.id, bytes, mimeType);
    let old: MediaAsset | null;
    try {
      old = await this.repo.replaceAvatar(principal, image, this.now());
    } catch (error) {
      try {
        const current = await this.repo.get(principal.user.id);
        if (current?.avatar?.cloudinaryAssetId === image.cloudinaryAssetId)
          return this.serialize(current);
        await this.images.destroy(image.publicId);
      } catch {
        logError(
          "Unattached image cleanup requires retry",
          new Error(`Unable to confirm attachment or cleanup for ${image.publicId}`),
        );
      }
      throw error;
    }
    await this.retire(old);
    return this.get(principal);
  }
  async remove(principal: Principal) {
    await this.retire(await this.repo.replaceAvatar(principal, null, this.now()));
    return this.get(principal);
  }
  async cleanupPending() {
    const pending = await this.repo.pendingDeletion();
    await this.cleanupAssets(pending);
    return pending.length;
  }
  async cleanupAssets(assets: MediaAsset[]) {
    for (const asset of assets) await this.retire(asset);
  }
}
