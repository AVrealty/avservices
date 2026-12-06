import { useCallback, useId, useState } from "react";
import { Icon } from "@/components/common/Icon";
import type { RequestAttachment } from "@/types/serviceRequest";
import {
  formatFileSize,
  MAX_ATTACHMENTS,
  MEDIA_ACCEPT,
  validateRequestMedia,
} from "@/utils/serviceRequestMedia";

function MediaPreview({ attachment }: { attachment: RequestAttachment }) {
  const [failed, setFailed] = useState(false);
  const attachPreview = useCallback(
    (element: HTMLImageElement | HTMLVideoElement | null) => {
      if (!element) return;
      const url = URL.createObjectURL(attachment.file);
      element.src = url;
      return () => {
        element.removeAttribute("src");
        URL.revokeObjectURL(url);
      };
    },
    [attachment.file],
  );

  if (failed)
    return (
      <div className="flex h-40 flex-col items-center justify-center gap-2 bg-slate-100 p-4 text-center text-sm text-muted">
        <Icon name={attachment.kind === "image" ? "eye" : "play"} />
        <span>Preview unavailable. Your file is still attached.</span>
      </div>
    );
  return attachment.kind === "image" ? (
    <img
      ref={attachPreview}
      alt={`Attachment: ${attachment.file.name}`}
      onError={() => setFailed(true)}
      className="h-40 w-full bg-slate-100 object-cover"
    />
  ) : (
    <video
      ref={attachPreview}
      controls
      preload="metadata"
      aria-label={`Video attachment: ${attachment.file.name}`}
      onError={() => setFailed(true)}
      className="h-40 w-full bg-navy object-contain"
    />
  );
}

export function MediaAttachments({
  attachments,
  onAdd,
  onRemove,
}: {
  attachments: RequestAttachment[];
  onAdd: (files: { file: File; kind: RequestAttachment["kind"] }[]) => void;
  onRemove: (id: string) => void;
}) {
  const [errors, setErrors] = useState<string[]>([]);
  const inputId = useId();
  return (
    <div>
      <label htmlFor={inputId} className="mb-2 block text-base font-medium">
        Photos & videos <span className="text-sm font-normal text-muted">(optional)</span>
      </label>
      <p id={`${inputId}-help`} className="mb-4 text-sm">
        Add up to 6 files: images up to 20 MB each, videos up to 200 MB each, 1.2 GB total.
      </p>
      <div className="rounded-md border border-dashed border-slate-300 bg-slate-50 p-5">
        <div className="mb-3 flex items-center gap-3">
          <Icon name="camera" className="size-6 text-brand" />
          <span className="text-sm font-medium">JPG, PNG, WebP, GIF, MP4, MOV, or WebM</span>
        </div>
        <input
          id={inputId}
          type="file"
          multiple
          accept={MEDIA_ACCEPT}
          aria-describedby={`${inputId}-help ${inputId}-errors`}
          className="block w-full min-w-0 text-sm text-muted file:mr-4 file:cursor-pointer file:rounded file:border-0 file:bg-navy file:px-4 file:py-2.5 file:text-sm file:font-medium file:text-white hover:file:bg-navy-soft"
          onChange={(event) => {
            const result = validateRequestMedia(Array.from(event.target.files ?? []), attachments);
            setErrors(result.errors);
            if (result.accepted.length) onAdd(result.accepted);
            event.target.value = "";
          }}
        />
        <p className="mt-3 text-xs">
          {attachments.length} of {MAX_ATTACHMENTS} files attached
        </p>
      </div>
      <div id={`${inputId}-errors`} role="alert" className="mt-3 empty:hidden">
        {errors.length > 0 && (
          <ul className="space-y-1 text-sm text-red-700">
            {errors.map((error, index) => (
              <li key={`${index}-${error}`}>{error}</li>
            ))}
          </ul>
        )}
      </div>
      {attachments.length > 0 && (
        <ul className="mt-5 grid gap-4 sm:grid-cols-2">
          {attachments.map((attachment) => (
            <li key={attachment.id} className="overflow-hidden rounded-md border border-line">
              <MediaPreview attachment={attachment} />
              <div className="flex items-start justify-between gap-3 p-3">
                <div className="min-w-0">
                  <p
                    className="truncate text-sm font-medium text-navy"
                    title={attachment.file.name}
                  >
                    {attachment.file.name}
                  </p>
                  <p className="mt-1 text-xs">
                    {formatFileSize(attachment.file.size)} ·{" "}
                    {attachment.kind === "image" ? "Photo" : "Video"}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={`Remove ${attachment.file.name}`}
                  className="grid size-9 shrink-0 place-items-center rounded border border-line text-muted hover:border-red-300 hover:text-red-700"
                  onClick={() => {
                    onRemove(attachment.id);
                    setErrors([]);
                  }}
                >
                  <Icon name="close" className="size-4" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
