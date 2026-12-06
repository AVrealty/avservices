import type { AttachmentKind, RequestAttachment } from "@/types/serviceRequest";

const MB = 1024 * 1024;
export const MAX_ATTACHMENTS = 6;
export const MAX_IMAGE_BYTES = 20 * MB;
export const MAX_VIDEO_BYTES = 200 * MB;
export const MAX_TOTAL_BYTES = 1200 * MB;
export const MEDIA_ACCEPT =
  ".jpg,.jpeg,.png,.webp,.gif,.mp4,.mov,.webm,image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm";

const formats: Record<string, { kind: AttachmentKind; mime: string }> = {
  jpg: { kind: "image", mime: "image/jpeg" },
  jpeg: { kind: "image", mime: "image/jpeg" },
  png: { kind: "image", mime: "image/png" },
  webp: { kind: "image", mime: "image/webp" },
  gif: { kind: "image", mime: "image/gif" },
  mp4: { kind: "video", mime: "video/mp4" },
  mov: { kind: "video", mime: "video/quicktime" },
  webm: { kind: "video", mime: "video/webm" },
};

export function validateRequestMedia(files: File[], existing: RequestAttachment[]) {
  const accepted: { file: File; kind: AttachmentKind }[] = [];
  const errors: string[] = [];
  let totalBytes = existing.reduce((sum, attachment) => sum + attachment.file.size, 0);

  for (const file of files) {
    const format = formats[file.name.split(".").pop()?.toLowerCase() ?? ""];
    if (!format || (file.type && file.type !== format.mime)) {
      errors.push(`${file.name}: use JPG, PNG, WebP, GIF, MP4, MOV, or WebM.`);
      continue;
    }
    if (file.size === 0) {
      errors.push(`${file.name}: this file is empty.`);
      continue;
    }
    const limit = format.kind === "image" ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES;
    if (file.size > limit) {
      errors.push(
        `${file.name}: ${format.kind === "image" ? "images must be 20 MB or smaller" : "videos must be 200 MB or smaller"}.`,
      );
      continue;
    }
    const duplicate = [
      ...existing.map((attachment) => attachment.file),
      ...accepted.map((attachment) => attachment.file),
    ].some(
      (item) =>
        item.name === file.name &&
        item.size === file.size &&
        item.lastModified === file.lastModified,
    );
    if (duplicate) {
      errors.push(`${file.name}: this file has already been added.`);
      continue;
    }
    if (existing.length + accepted.length >= MAX_ATTACHMENTS) {
      errors.push(`${file.name}: you can attach up to ${MAX_ATTACHMENTS} files.`);
      continue;
    }
    if (totalBytes + file.size > MAX_TOTAL_BYTES) {
      errors.push(`${file.name}: attachments must total 1.2 GB or less.`);
      continue;
    }
    accepted.push({ file, kind: format.kind });
    totalBytes += file.size;
  }
  return { accepted, errors };
}
export function requestMimeType(file: File) {
  return formats[file.name.split(".").pop()?.toLowerCase() ?? ""]?.mime ?? file.type;
}

export function formatFileSize(bytes: number) {
  return bytes < MB
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / MB).toFixed(1)} MB`;
}
