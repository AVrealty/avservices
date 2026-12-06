import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import type { Config } from "../../config/env.js";
import { AppError } from "../../middleware/errors.js";
import { logError } from "../../utils/logger.js";
import { MAX_AVATAR_BYTES, type ImageService } from "./media.types.js";
import { validateAvatar } from "./avatar.validation.js";

export function avatarUrl(cloudName: string | undefined, publicId: string | null | undefined) {
  if (!cloudName || !publicId) return null;
  return `https://res.cloudinary.com/${encodeURIComponent(cloudName)}/image/upload/c_fill,g_auto,h_256,w_256/f_auto,q_auto/${publicId.split("/").map(encodeURIComponent).join("/")}`;
}
export function cloudinarySignature(parameters: Record<string, string>, secret: string) {
  const payload = Object.entries(parameters)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("&");
  return createHash("sha1")
    .update(payload + secret)
    .digest("hex");
}
const assetSchema = z.object({
  asset_id: z.string().min(1),
  public_id: z.string().min(1),
  resource_type: z.literal("image"),
  type: z.literal("upload"),
  bytes: z.number().int().positive().max(MAX_AVATAR_BYTES),
  format: z.enum(["jpg", "jpeg", "png", "webp"]),
});
export function createImageService(config: Config, send: typeof fetch = fetch): ImageService {
  const configured = Boolean(
    config.CLOUDINARY_CLOUD_NAME && config.CLOUDINARY_API_KEY && config.CLOUDINARY_API_SECRET,
  );
  async function call(
    action: "upload" | "destroy",
    parameters: Record<string, string>,
    file?: Buffer,
    mime?: string,
  ) {
    if (!configured)
      throw new AppError(
        503,
        "MEDIA_NOT_CONFIGURED",
        "Profile picture uploads are not configured yet. You can still update your name and phone.",
      );
    const fields = { ...parameters, timestamp: String(Math.floor(Date.now() / 1000)) };
    const form = new FormData();
    for (const [key, value] of Object.entries(fields)) form.append(key, value);
    form.append("api_key", config.CLOUDINARY_API_KEY!);
    form.append("signature", cloudinarySignature(fields, config.CLOUDINARY_API_SECRET!));
    if (file)
      form.append("file", new Blob([new Uint8Array(file)], { type: mime }), "profile-picture");
    let providerStatus: number | undefined;
    try {
      const response = await send(
        `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.CLOUDINARY_CLOUD_NAME!)}/image/${action}`,
        { method: "POST", body: form, signal: AbortSignal.timeout(20_000) },
      );
      providerStatus = response.status;
      if (!response.ok) throw new Error(`Cloudinary HTTP ${response.status}`);
      return (await response.json()) as unknown;
    } catch {
      // Provider errors can contain signed requests and credentials; retain only safe diagnostics.
      logError(
        `Cloudinary ${action} failed`,
        new Error(
          providerStatus
            ? `Media provider HTTP ${providerStatus}`
            : "Media provider network request did not complete successfully",
        ),
      );
      throw new AppError(
        503,
        "MEDIA_UNAVAILABLE",
        "The image service could not complete the request. Please try again.",
      );
    }
  }
  async function destroy(publicId: string) {
    const result = z
      .object({ result: z.enum(["ok", "not found"]) })
      .safeParse(await call("destroy", { public_id: publicId, invalidate: "true" }));
    if (!result.success)
      throw new AppError(503, "MEDIA_UNAVAILABLE", "The image service could not confirm deletion.");
  }
  return {
    configured,
    url: (publicId) => avatarUrl(config.CLOUDINARY_CLOUD_NAME, publicId),
    destroy,
    async upload(userId, bytes, mimeType) {
      validateAvatar(bytes, mimeType);
      const publicId = `av-services/avatars/${userId}/${randomUUID()}`;
      try {
        const result = assetSchema.parse(
          await call(
            "upload",
            {
              public_id: publicId,
              overwrite: "false",
              allowed_formats: "jpg,png,webp",
              transformation: "c_limit,w_1024,h_1024",
              type: "upload",
            },
            bytes,
            mimeType,
          ),
        );
        if (result.public_id !== publicId) throw new Error("Unexpected image identifier");
        return {
          publicId,
          cloudinaryAssetId: result.asset_id,
          sizeBytes: BigInt(result.bytes),
          mimeType:
            result.format === "png"
              ? "image/png"
              : result.format === "webp"
                ? "image/webp"
                : "image/jpeg",
        };
      } catch (error) {
        if (configured) {
          try {
            await destroy(publicId);
          } catch {
            logError(
              "Unattached image cleanup failed",
              new Error(`Retry provider cleanup for ${publicId}`),
            );
          }
        }
        if (error instanceof AppError) throw error;
        throw new AppError(
          503,
          "INVALID_MEDIA_RESPONSE",
          "The image service could not validate this picture. Please select another image.",
        );
      }
    },
  };
}
