import { AppError } from "../../middleware/errors.js";
import { MAX_AVATAR_BYTES } from "./media.types.js";

export function validateAvatar(bytes: unknown, mimeType: string): asserts bytes is Buffer {
  if (!Buffer.isBuffer(bytes) || bytes.length === 0)
    throw new AppError(400, "INVALID_IMAGE", "Select a JPG, PNG, or WebP profile picture.");
  if (bytes.length > MAX_AVATAR_BYTES)
    throw new AppError(413, "IMAGE_TOO_LARGE", "Profile pictures must be 5 MB or smaller.");
  const detected = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    ? "image/png"
    : bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
      ? "image/jpeg"
      : bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
          bytes.subarray(8, 12).toString("ascii") === "WEBP"
        ? "image/webp"
        : null;
  if (!detected || detected !== mimeType)
    throw new AppError(
      400,
      "INVALID_IMAGE",
      "The picture content must match a JPG, PNG, or WebP file. SVG and GIF are not supported.",
    );
}
