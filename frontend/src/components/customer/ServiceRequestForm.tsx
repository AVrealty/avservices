import { useRef, useState, type Dispatch, type SetStateAction } from "react";
import { useNavigate } from "react-router-dom";
import { serviceLocations } from "@/content/site";
import { Icon } from "@/components/common/Icon";
import { TextLink } from "@/components/common/TextLink";
import { MediaAttachments } from "./MediaAttachments";
import type { ServiceRequestDraft } from "@/types/serviceRequest";
import { serviceRequestAuthPath } from "@/utils/serviceRequestFlow";
import { LocationPicker } from "./LocationPicker";
import { isValidServiceLocation } from "@/utils/serviceLocation";
import { ServiceTypeSelect } from "./ServiceTypeSelect";
import { useServiceCatalogue } from "./useServiceCatalogue";
import { useRequestSubmission } from "./useRequestSubmission";
import { AuthNotice } from "@/components/auth/AuthNotice";
import { api } from "@/services/auth";
import { usePublicSession } from "@/components/auth/publicSessionContext";
import type { RequestPriority } from "@/types/requests";

const inputClass =
  "min-h-12 w-full min-w-0 rounded border border-slate-300 bg-white px-3 py-3 text-base text-navy placeholder:text-slate-400 focus:border-slate-500";
const labelClass = "mb-2 block text-base font-medium";

export function ServiceRequestForm({
  draft,
  onChange,
  accountStatus,
}: {
  draft: ServiceRequestDraft;
  onChange: Dispatch<SetStateAction<ServiceRequestDraft>>;
  accountStatus: "loading" | "guest" | "customer" | "other" | "error";
}) {
  const navigate = useNavigate();
  const locationField = useRef<HTMLDivElement>(null);
  const [locationError, setLocationError] = useState("");
  const [selectionError, setSelectionError] = useState("");
  const { session } = usePublicSession();
  const catalogue = useServiceCatalogue();
  const submission = useRequestSubmission(draft, onChange, session);
  const busy = submission.phase !== "idle";
  function discard(ids: string[]) {
    if (!session) return;
    for (const file of draft.attachments.filter(
      (file) => ids.includes(file.id) && file.uploadIntentId,
    ))
      void api(`/request-uploads/${file.uploadIntentId}/discard`, {
        body: {},
        csrfToken: session.csrfToken,
      }).catch(() => {
        if (import.meta.env.DEV && import.meta.env.MODE !== "test")
          console.warn("Unused request upload will be cleaned up after expiry.");
      });
  }
  function update(
    field: "address" | "city" | "postalCode" | "timing" | "description",
    value: string,
  ) {
    onChange((previous) => ({ ...previous, [field]: value }));
  }

  return (
    <form
      aria-label="Service request"
      className="space-y-7"
      onSubmit={(event) => {
        event.preventDefault();
        if (!["guest", "customer"].includes(accountStatus) || busy) return;
        if (draft.pendingSubmission && accountStatus === "customer") {
          void submission.submit();
          return;
        }
        if (!draft.categoryIds.length) {
          setSelectionError("Choose at least one service type.");
          return;
        }
        if (!isValidServiceLocation(draft.location)) {
          setLocationError(
            "Select the property location on the map, or enter its coordinates, before continuing.",
          );
          locationField.current?.focus();
          locationField.current?.scrollIntoView({ block: "center" });
          return;
        }
        if (accountStatus === "guest") navigate(serviceRequestAuthPath("register"));
        else {
          if (
            !catalogue.ready ||
            draft.categoryIds.some(
              (id) => !catalogue.categories.some((category) => category.id === id),
            )
          ) {
            setSelectionError("Review the selected services before submitting.");
            return;
          }
          setSelectionError("");
          void submission.submit();
        }
      }}
    >
      {catalogue.error && (
        <AuthNotice tone="error" message="The current service list could not be loaded.">
          <button type="button" onClick={catalogue.retry} className="font-semibold underline">
            Retry service list
          </button>
        </AuthNotice>
      )}
      {(submission.feedback || selectionError) && (
        <AuthNotice tone="error" message={submission.feedback || selectionError} autoFocus />
      )}
      {draft.pendingSubmission && !busy && (
        <AuthNotice
          tone="warning"
          message="Retry submission to confirm whether your request was saved. Your details are preserved."
        />
      )}
      <fieldset disabled={busy || Boolean(draft.pendingSubmission)} className="min-w-0 space-y-7">
        <ServiceTypeSelect
          value={draft.categoryIds}
          categories={catalogue.categories}
          disabled={busy || Boolean(draft.pendingSubmission)}
          error={selectionError}
          onChange={(categoryIds) => {
            setSelectionError("");
            onChange((previous) => ({ ...previous, categoryIds }));
          }}
        />
        <label className="block text-base font-medium">
          What needs attention? <span className="text-brand">*</span>
          <textarea
            required
            rows={5}
            maxLength={2000}
            value={draft.description}
            onChange={(event) => update("description", event.target.value)}
            className={`${inputClass} mt-2 resize-y`}
            placeholder="Describe what needs repair, installation, or maintenance."
          />
        </label>
        <p className="text-right text-xs">{draft.description.length} / 2,000</p>
        <label className="block text-base font-medium">
          Priority
          <select
            value={draft.priority}
            onChange={(event) =>
              onChange((previous) => ({
                ...previous,
                priority: event.target.value as RequestPriority,
              }))
            }
            className={`${inputClass} mt-2`}
          >
            <option value="low">Low</option>
            <option value="normal">Normal</option>
            <option value="high">High</option>
          </select>
        </label>
        <fieldset className="space-y-4">
          <legend className="mb-3 text-lg font-semibold">Where do you need help?</legend>
          <div>
            <label className={labelClass} htmlFor="request-address">
              Street address <span className="text-brand">*</span>
            </label>
            <input
              id="request-address"
              name="address"
              value={draft.address}
              required
              maxLength={250}
              autoComplete="street-address"
              placeholder="Street and unit number"
              className={inputClass}
              onChange={(event) => update("address", event.target.value)}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-[1.4fr_1fr]">
            <div>
              <label className={labelClass} htmlFor="request-city">
                City <span className="text-brand">*</span>
              </label>
              <input
                id="request-city"
                name="city"
                value={draft.city}
                required
                maxLength={100}
                autoComplete="address-level2"
                list="service-cities"
                className={inputClass}
                onChange={(event) => update("city", event.target.value)}
              />
              <datalist id="service-cities">
                {serviceLocations.map((location) => (
                  <option key={location.city} value={location.city} />
                ))}
              </datalist>
            </div>
            <div>
              <label className={labelClass} htmlFor="request-zip">
                ZIP code <span className="text-brand">*</span>
              </label>
              <input
                id="request-zip"
                name="postalCode"
                value={draft.postalCode}
                required
                pattern="[0-9]{5}(-[0-9]{4})?"
                maxLength={10}
                autoComplete="postal-code"
                inputMode="numeric"
                placeholder="78253"
                title="Enter a five-digit ZIP code or ZIP+4."
                className={inputClass}
                onChange={(event) => update("postalCode", event.target.value)}
              />
            </div>
          </div>
          <p className="text-sm">
            The team confirms service availability for your address before scheduling.
          </p>
        </fieldset>
        <div ref={locationField} tabIndex={-1} className="scroll-mt-28 rounded">
          <LocationPicker
            value={draft.location}
            error={locationError}
            onChange={(location) => {
              onChange((previous) => ({ ...previous, location }));
              setLocationError("");
            }}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="request-timing">
            Preferred timing <span className="text-sm font-normal text-muted">(optional)</span>
          </label>
          <select
            id="request-timing"
            name="timing"
            value={draft.timing}
            className={inputClass}
            onChange={(event) => update("timing", event.target.value)}
          >
            <option value="">No preference</option>
            <option value="soon">As soon as available</option>
            <option value="this-week">This week</option>
            <option value="planning">Planning ahead</option>
          </select>
          <p className="mt-2 text-sm">This is a preference, not a confirmed appointment.</p>
        </div>
        <MediaAttachments
          attachments={draft.attachments}
          onAdd={(files) => {
            const additions = files.map((item) => ({ ...item, id: crypto.randomUUID() }));
            onChange((previous) => ({
              ...previous,
              attachments: [...previous.attachments, ...additions],
            }));
          }}
          onRemove={(id) => {
            discard([id]);
            onChange((previous) => ({
              ...previous,
              attachments: previous.attachments.filter((item) => item.id !== id),
            }));
          }}
        />
      </fieldset>
      {submission.progress && (
        <div role="status" className="space-y-2 text-sm">
          <p className="break-words">
            Uploading {submission.progress.filename}: {submission.progress.percent}%
          </p>
          <progress
            aria-label="Attachment upload"
            max={100}
            value={submission.progress.percent}
            className="w-full accent-brand"
          />
        </div>
      )}
      {submission.phase === "uploading" && (
        <button type="button" onClick={submission.cancel} className="text-sm font-medium underline">
          Cancel upload
        </button>
      )}
      <div className="border-t border-line pt-6">
        {accountStatus !== "customer" && (
          <div className="mb-5 flex items-start gap-3 rounded bg-paper p-4">
            <Icon name="lock" className="mt-0.5 size-5 text-brand" />
            <p className="text-sm">
              {accountStatus === "guest" ? (
                <>
                  <strong className="font-semibold text-navy">
                    A customer account is required.
                  </strong>{" "}
                  Create an account or log in before submitting your service request.
                </>
              ) : accountStatus === "loading" ? (
                "Checking your account before continuing…"
              ) : accountStatus === "other" ? (
                "A customer account is required to submit service requests."
              ) : (
                "We couldn’t check your account. Use Check account again to retry. Your draft is still here."
              )}
            </p>
          </div>
        )}
        <button
          type="submit"
          disabled={
            !["guest", "customer"].includes(accountStatus) ||
            busy ||
            (accountStatus === "customer" && !catalogue.ready && !draft.pendingSubmission)
          }
          className="flex min-h-[50px] w-full items-center justify-between gap-4 rounded border border-brand bg-brand px-5 py-3.5 text-base font-semibold text-white transition-colors hover:border-brand-dark hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-60"
        >
          {busy
            ? submission.phase === "uploading"
              ? "Uploading files…"
              : "Submitting request…"
            : draft.pendingSubmission
              ? "Retry submission"
              : accountStatus === "guest"
                ? "Create account to submit"
                : accountStatus === "loading"
                  ? "Checking account…"
                  : "Submit request"}
          <Icon name="arrow" className="size-5" />
        </button>
        {accountStatus === "guest" && (
          <p className="mt-4 text-center text-sm">
            Already have an account?{" "}
            <TextLink href={serviceRequestAuthPath("login")} className="ml-1 text-sm text-brand">
              Log in to continue
            </TextLink>
          </p>
        )}
      </div>
    </form>
  );
}
