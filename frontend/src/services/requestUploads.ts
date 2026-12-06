import { api, ApiError } from "./auth";
import { requestMimeType } from "@/utils/serviceRequestMedia";
import type { RequestAttachment } from "@/types/serviceRequest";

type UploadIntent = {
  id: string;
  state: string;
  upload: { url: string; fields: Record<string, string> } | null;
};
function sendChunk(
  url: string,
  fields: Record<string, string>,
  file: File,
  start: number,
  end: number,
  uploadId: string,
  chunked: boolean,
  signal: AbortSignal,
  progress: (bytes: number) => void,
) {
  return new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    const finish = (error?: Error) => {
      signal.removeEventListener("abort", abort);
      if (error) reject(error);
      else resolve();
    };
    const abort = () => {
      request.abort();
      finish(new DOMException("Upload cancelled.", "AbortError"));
    };
    if (signal.aborted) {
      abort();
      return;
    }
    signal.addEventListener("abort", abort, { once: true });
    const body = new FormData();
    for (const [name, value] of Object.entries(fields)) body.append(name, value);
    body.append("file", file.slice(start, end, file.type), file.name);
    request.open("POST", url);
    request.timeout = 180_000;
    if (chunked) {
      request.setRequestHeader("X-Unique-Upload-Id", uploadId);
      request.setRequestHeader("Content-Range", `bytes ${start}-${end - 1}/${file.size}`);
    }
    request.upload.onprogress = (event) =>
      progress(
        start +
          Math.min(
            end - start,
            event.lengthComputable ? (event.loaded / event.total) * (end - start) : 0,
          ),
      );
    request.onload = () =>
      finish(
        request.status >= 200 && request.status < 300
          ? undefined
          : new ApiError(
              "UPLOAD_FAILED",
              "The file could not be uploaded. Please retry.",
              request.status,
            ),
      );
    request.onerror = () =>
      finish(new ApiError("NETWORK_ERROR", "The upload connection failed. Please retry.", 0));
    request.ontimeout = () =>
      finish(new ApiError("UPLOAD_TIMEOUT", "The upload timed out. Please retry.", 0));
    request.send(body);
  });
}
export async function uploadRequestAttachment(
  file: RequestAttachment,
  draftKey: string,
  csrfToken: string,
  signal: AbortSignal,
  onIntent: (id: string) => void,
  progress: (percent: number) => void,
  basePath = "/request-uploads",
) {
  if (file.uploadIntentId && file.uploadReady) return file.uploadIntentId;
  if (file.uploadIntentId) {
    try {
      await api(`${basePath}/${file.uploadIntentId}/complete`, { body: {}, csrfToken });
      progress(100);
      return file.uploadIntentId;
    } catch (error) {
      if (error instanceof ApiError && [400, 401, 403, 404, 409, 410].includes(error.status))
        throw error;
    }
  }
  const intent = await api<UploadIntent>(basePath, {
    body: {
      draftKey,
      clientFileKey: file.id,
      filename: file.file.name,
      mimeType: requestMimeType(file.file),
      sizeBytes: file.file.size,
    },
    csrfToken,
  });
  onIntent(intent.id);
  if (intent.upload) {
    const target = new URL(intent.upload.url);
    if (
      target.origin !== "https://api.cloudinary.com" ||
      !/^\/v1_1\/[\w-]+\/(image|video)\/upload$/.test(target.pathname)
    )
      throw new Error("The upload destination could not be verified.");
    const chunked = file.file.size > 100 * 1024 * 1024;
    const chunkSize = chunked ? 6 * 1024 * 1024 : file.file.size;
    const uploadId = crypto.randomUUID();
    try {
      for (let start = 0; start < file.file.size; start += chunkSize) {
        if (signal.aborted) throw new DOMException("Upload cancelled.", "AbortError");
        await sendChunk(
          target.href,
          intent.upload.fields,
          file.file,
          start,
          Math.min(start + chunkSize, file.file.size),
          uploadId,
          chunked,
          signal,
          (bytes) => progress(Math.round((bytes / file.file.size) * 95)),
        );
      }
    } catch (error) {
      if (!signal.aborted) {
        try {
          await api(`${basePath}/${intent.id}/complete`, { body: {}, csrfToken });
          progress(100);
          return intent.id;
        } catch {
          /* Keep the original upload error; the draft retains the intent for retry. */
        }
      }
      throw error;
    }
  }
  if (signal.aborted) throw new DOMException("Upload cancelled.", "AbortError");
  await api(`${basePath}/${intent.id}/complete`, { body: {}, csrfToken });
  progress(100);
  return intent.id;
}
