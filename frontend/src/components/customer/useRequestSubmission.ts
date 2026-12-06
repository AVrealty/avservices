import { useRef, useState, type Dispatch, type SetStateAction } from "react";
import { useNavigate } from "react-router-dom";
import { api, ApiError, errorMessage, type Session } from "@/services/auth";
import { uploadRequestAttachment } from "@/services/requestUploads";
import { createServiceRequestDraft } from "@/utils/serviceRequestFlow";
import type { RequestSubmission } from "@/types/requests";
import type { ServiceRequestDraft } from "@/types/serviceRequest";

export function useRequestSubmission(
  draft: ServiceRequestDraft,
  onChange: Dispatch<SetStateAction<ServiceRequestDraft>>,
  session: Session | null,
) {
  const navigate = useNavigate();
  const controller = useRef<AbortController | null>(null);
  const running = useRef(false);
  const [phase, setPhase] = useState<"idle" | "uploading" | "submitting">("idle");
  const [feedback, setFeedback] = useState("");
  const [progress, setProgress] = useState<{ filename: string; percent: number } | null>(null);
  async function submit() {
    if (!session || session.user.role !== "customer" || running.current || !draft.location) return;
    running.current = true;
    controller.current = new AbortController();
    setFeedback("");
    try {
      let body = draft.pendingSubmission;
      if (!body) {
        setPhase("uploading");
        const attachments: RequestSubmission["attachments"] = [];
        for (const file of draft.attachments) {
          const uploadIntentId = await uploadRequestAttachment(
            file,
            draft.submissionKey,
            session.csrfToken,
            controller.current.signal,
            (id) =>
              onChange((previous) => ({
                ...previous,
                attachments: previous.attachments.map((entry) =>
                  entry.id === file.id ? { ...entry, uploadIntentId: id } : entry,
                ),
              })),
            (percent) => setProgress({ filename: file.file.name, percent }),
          );
          onChange((previous) => ({
            ...previous,
            attachments: previous.attachments.map((entry) =>
              entry.id === file.id ? { ...entry, uploadIntentId, uploadReady: true } : entry,
            ),
          }));
          attachments.push({ uploadIntentId });
        }
        body = {
          submissionKey: draft.submissionKey,
          categoryIds: draft.categoryIds,
          description: draft.description.trim(),
          priority: draft.priority,
          streetAddress: draft.address,
          city: draft.city,
          postalCode: draft.postalCode,
          location: draft.location,
          preferredTiming:
            draft.timing === "this-week"
              ? "this_week"
              : (draft.timing as RequestSubmission["preferredTiming"]) || null,
          attachments,
        };
        if (controller.current.signal.aborted)
          throw new DOMException("Upload cancelled.", "AbortError");
        onChange((previous) => ({ ...previous, pendingSubmission: body }));
      }
      setPhase("submitting");
      const result = await api<{ request: { id: string; reference: string } }>("/requests", {
        body,
        csrfToken: session.csrfToken,
      });
      onChange(createServiceRequestDraft());
      navigate(`/customer/requests/${result.request.id}`, {
        state: { submittedReference: result.request.reference },
      });
    } catch (error) {
      const uncertain =
        error instanceof ApiError &&
        (error.status === 0 || error.status >= 500 || error.code === "SUBMISSION_CONFLICT");
      if (!uncertain) onChange((previous) => ({ ...previous, pendingSubmission: undefined }));
      setFeedback(
        error instanceof DOMException && error.name === "AbortError"
          ? "Upload cancelled. Your request has not been submitted."
          : errorMessage(error),
      );
    } finally {
      running.current = false;
      setPhase("idle");
      setProgress(null);
    }
  }
  return { submit, phase, feedback, progress, cancel: () => controller.current?.abort() };
}
