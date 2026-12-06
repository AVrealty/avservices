import type { users, mediaAssets } from "../../db/schema/index.js";
import type { Principal } from "../auth/auth.types.js";
import type { UploadedAvatar } from "../../services/media/media.types.js";

export type ProfileUpdate = {
  fullName: string;
  phone: string | null;
  secondaryPhone?: string | null;
};
export type MediaAsset = typeof mediaAssets.$inferSelect;
export type ProfileRecord = {
  user: typeof users.$inferSelect;
  technicianStatus: "unverified" | "verified" | null;
  avatar: MediaAsset | null;
};
export interface ProfileRepository {
  get(userId: string): Promise<ProfileRecord | null>;
  update(principal: Principal, input: ProfileUpdate, now: Date): Promise<void>;
  replaceAvatar(
    principal: Principal,
    image: UploadedAvatar | null,
    now: Date,
  ): Promise<MediaAsset | null>;
  pendingDeletion(): Promise<MediaAsset[]>;
  markDeleted(id: string, now: Date): Promise<void>;
}
