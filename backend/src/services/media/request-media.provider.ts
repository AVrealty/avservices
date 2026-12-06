import { v2 as cloudinary } from "cloudinary";
import { z } from "zod";
import type { Config } from "../../config/env.js";
import { AppError } from "../../middleware/errors.js";
import { cloudinarySignature } from "./cloudinary.service.js";
import { uploadFormats, requestLimits } from "../../modules/requests/requests.validation.js";
import type { RequestMediaProvider } from "../../modules/requests/requests.types.js";

const providerAsset = z.object({
  asset_id: z.string().min(1),
  public_id: z.string().min(1),
  resource_type: z.enum(["image", "video"]),
  type: z.literal("authenticated"),
  bytes: z.number().int().positive(),
  format: z.string(),
  width: z.number().positive(),
  height: z.number().positive(),
});
const mediaFormat = (mime: string) =>
  ({
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
    "video/mp4": "mp4",
    "video/quicktime": "mov",
    "video/webm": "webm",
  })[mime];
export function createRequestMediaProvider(
  config: Config,
  send: typeof fetch = fetch,
): RequestMediaProvider {
  const options = {
    cloud_name: config.CLOUDINARY_CLOUD_NAME,
    api_key: config.CLOUDINARY_API_KEY,
    api_secret: config.CLOUDINARY_API_SECRET,
    secure: true,
    timeout: 25_000,
  };
  function configured() {
    if (!options.cloud_name || !options.api_key || !options.api_secret)
      throw new AppError(
        503,
        "MEDIA_NOT_CONFIGURED",
        "Attachments are temporarily unavailable. You can submit a request without files.",
      );
  }
  return {
    sign(intent) {
      configured();
      const format = uploadFormats[intent.declaredMimeType as keyof typeof uploadFormats];
      const preset = (
        intent.resourceType === "image"
          ? config.CLOUDINARY_REQUEST_IMAGE_PRESET
          : config.CLOUDINARY_REQUEST_VIDEO_PRESET
      )?.trim();
      const fields: Record<string, string> = {
        public_id: intent.publicId,
        timestamp: String(Math.floor(intent.createdAt.getTime() / 1000)),
        type: "authenticated",
        overwrite: "false",
        allowed_formats: format.formats.join(","),
        ...(preset ? { upload_preset: preset } : {}),
      };
      return {
        url: `https://api.cloudinary.com/v1_1/${encodeURIComponent(options.cloud_name!)}/${intent.resourceType}/upload`,
        fields: {
          ...fields,
          api_key: options.api_key!,
          signature: cloudinarySignature(fields, options.api_secret!),
        },
      };
    },
    async verify(intent) {
      configured();
      let raw: unknown;
      try {
        raw = await cloudinary.api.resource(intent.publicId, {
          ...options,
          type: "authenticated",
          resource_type: intent.resourceType,
        });
      } catch {
        throw new AppError(
          503,
          "MEDIA_UNAVAILABLE",
          "The upload could not be confirmed. Please retry.",
        );
      }
      const checked = providerAsset.safeParse(raw),
        format = uploadFormats[intent.declaredMimeType as keyof typeof uploadFormats];
      if (
        !checked.success ||
        checked.data.public_id !== intent.publicId ||
        checked.data.resource_type !== intent.resourceType ||
        !(format.formats as readonly string[]).includes(checked.data.format) ||
        checked.data.bytes !== intent.declaredSizeBytes ||
        checked.data.bytes >
          (intent.resourceType === "image" ? requestLimits.imageBytes : requestLimits.videoBytes)
      )
        throw new AppError(
          400,
          "INVALID_UPLOAD",
          "This attachment could not be validated. Remove it and choose another file.",
        );
      return {
        publicId: intent.publicId,
        cloudinaryAssetId: checked.data.asset_id,
        resourceType: intent.resourceType,
        mimeType: intent.declaredMimeType,
        sizeBytes: BigInt(checked.data.bytes),
      };
    },
    async destroy(intent) {
      configured();
      // resource_type is not part of an upload signature; reconcile every endpoint a stale/misused signature could target.
      for (const resource_type of ["image", "video", "raw"]) {
        try {
          const result = await cloudinary.uploader.destroy(intent.publicId, {
            ...options,
            resource_type,
            type: "authenticated",
            invalidate: true,
          });
          if (!["ok", "not found"].includes(result.result)) throw new Error("Unconfirmed deletion");
        } catch {
          throw new AppError(503, "MEDIA_UNAVAILABLE", "Attachment cleanup will be retried.");
        }
      }
    },
    async read(asset, range) {
      configured();
      const format = mediaFormat(asset.mimeType);
      if (
        !format ||
        !["image", "video"].includes(asset.resourceType) ||
        asset.deliveryType !== "authenticated" ||
        !/^av-services\/requests\/[a-f0-9-]+\/[a-f0-9-]+$/.test(asset.publicId)
      )
        throw new AppError(404, "ATTACHMENT_NOT_FOUND", "This attachment is not available.");
      const url = cloudinary.url(asset.publicId, {
        ...options,
        sign_url: true,
        type: "authenticated",
        resource_type: asset.resourceType,
        format,
      });
      try {
        const response = await send(url, {
          redirect: "error",
          headers: range ? { Range: range } : undefined,
          signal: AbortSignal.timeout(900_000),
        });
        if (![200, 206, 416].includes(response.status)) {
          await response.body?.cancel();
          throw new Error("Provider unavailable");
        }
        return response;
      } catch {
        throw new AppError(
          503,
          "MEDIA_UNAVAILABLE",
          "This attachment could not be loaded. Please try again.",
        );
      }
    },
  };
}
