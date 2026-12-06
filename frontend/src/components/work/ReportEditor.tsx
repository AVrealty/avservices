import { useEffect, useRef, useState } from "react";
import type { ServiceWork, WorkAssignment, WorkReport } from "@/types/work";
import type { RequestAttachment } from "@/types/serviceRequest";
import { MediaAttachments } from "@/components/customer/MediaAttachments";
import { uploadRequestAttachment } from "@/services/requestUploads";
import { api, errorMessage } from "@/services/auth";
import type { useWorkOperation } from "./useWorkOperation";

const input = "mt-2 w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm";
export function ReportEditor({
  work,
  assignment,
  kind,
  draft,
  operation,
}: {
  work: ServiceWork;
  assignment: WorkAssignment;
  kind: WorkReport["kind"];
  draft?: WorkReport;
  operation: ReturnType<typeof useWorkOperation>;
}) {
  const [actualDate, setDate] = useState(
    draft?.actualDate ??
      new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date()),
  );
  const [outcome, setOutcome] = useState(draft?.outcome ?? "completed");
  const [findings, setFindings] = useState(draft?.findings ?? ""),
    [recommendations, setRecommendations] = useState(draft?.recommendations ?? ""),
    [parts, setParts] = useState(draft?.parts ?? "");
  const [appointmentId, setAppointment] = useState(
    draft?.appointmentId ?? assignment.appointments[0]?.id ?? "",
  );
  const [existing, setExisting] = useState(draft?.attachments ?? []),
    [files, setFiles] = useState<RequestAttachment[]>([]);
  const eligible = assignment.services.filter((service) => {
    const state = work.services?.find((item) => item.id === service.id);
    return kind === "inspection" ? state?.inspectionRequired !== false : !state || state.canReport;
  });
  const [selectedServices, setSelectedServices] = useState(
    (draft?.services ?? eligible).map((service) => service.id),
  );
  const [uploading, setUploading] = useState(false),
    [uploadError, setUploadError] = useState(""),
    [progress, setProgress] = useState("");
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  async function removeFile(id: string) {
    const file = files.find((row) => row.id === id);
    if (!file || operation.locked || uploading) return;
    if (file.uploadIntentId) {
      setUploading(true);
      setProgress("Removing file…");
      setUploadError("");
      try {
        await api(`/service-work/uploads/${file.uploadIntentId}/discard`, {
          body: {},
          csrfToken: operation.csrfToken,
        });
      } catch (cause) {
        setUploadError(errorMessage(cause));
        return;
      } finally {
        setUploading(false);
        setProgress("");
      }
    }
    setFiles((previous) => previous.filter((row) => row.id !== id));
  }
  async function save(submit: boolean) {
    if (operation.locked || uploading) return;
    setUploadError("");
    try {
      if (existing.length + files.length > 6) throw new Error("Attach up to six files in total.");
      if (!selectedServices.length) throw new Error("Choose at least one completed service.");
      const ids = existing.map((file) => file.uploadIntentId).filter((id): id is string => !!id);
      if (files.length) {
        if (!draft) throw new Error("Save your draft before attaching files.");
        setUploading(true);
        abort.current = new AbortController();
        for (const file of files) {
          const id = await uploadRequestAttachment(
            file,
            draft.id,
            operation.csrfToken,
            abort.current.signal,
            (id) => {
              setFiles((previous) =>
                previous.map((row) => (row.id === file.id ? { ...row, uploadIntentId: id } : row)),
              );
            },
            (percent) => setProgress(`${file.file.name}: ${percent}%`),
            "/service-work/uploads",
          );
          setFiles((previous) =>
            previous.map((row) =>
              row.id === file.id ? { ...row, uploadIntentId: id, uploadReady: true } : row,
            ),
          );
          ids.push(id);
        }
      }
      await operation.run({
        action: "report_save",
        assignmentId: assignment.id,
        requestItemIds: selectedServices,
        kind,
        ...(draft ? { id: draft.id, expectedVersion: draft.version } : {}),
        ...(kind === "inspection" ? { appointmentId } : {}),
        actualDate,
        outcome,
        findings,
        recommendations,
        parts,
        uploadIntentIds: ids,
        submit,
      });
    } catch (cause) {
      setUploadError(errorMessage(cause));
    } finally {
      setUploading(false);
      setProgress("");
    }
  }
  const disabled = operation.locked || uploading;
  return (
    <section
      className="mt-5 rounded-lg border border-line p-4 sm:p-5"
      aria-label={`${kind} report editor`}
    >
      <h3 className="text-base capitalize">
        {kind} report · {assignment.services.map((service) => service.name).join(", ")}
      </h3>
      <form
        className="mt-4 space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void save(true);
        }}
      >
        <fieldset disabled={disabled} className="space-y-4 disabled:opacity-60">
          {kind === "completion" && (
            <fieldset className="space-y-2">
              <legend className="mb-2 text-sm font-medium">Services completed</legend>
              {eligible.map((service) => (
                <label key={service.id} className="flex items-center gap-3 text-sm">
                  <input
                    type="checkbox"
                    checked={selectedServices.includes(service.id)}
                    onChange={(event) =>
                      setSelectedServices((previous) =>
                        event.target.checked
                          ? [...previous, service.id]
                          : previous.filter((id) => id !== service.id),
                      )
                    }
                  />
                  {service.name}
                </label>
              ))}
            </fieldset>
          )}
          {kind === "inspection" && (
            <label className="block text-sm font-medium">
              Inspection date
              <select
                className={input}
                required
                value={appointmentId}
                onChange={(event) => setAppointment(event.target.value)}
              >
                <option value="">Select inspection</option>
                {assignment.appointments.map((visit) => (
                  <option key={visit.id} value={visit.id}>
                    {visit.inspectionDate}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium">
              Visit date
              <input
                type="date"
                required
                className={input}
                value={actualDate}
                onChange={(event) => setDate(event.target.value)}
              />
            </label>
            <label className="block text-sm font-medium">
              Visit outcome
              <select
                className={input}
                value={outcome}
                onChange={(event) => setOutcome(event.target.value as typeof outcome)}
              >
                <option value="completed">
                  {kind === "inspection" ? "Inspected" : "Work completed"}
                </option>
                <option value="unable">Unable to complete</option>
              </select>
            </label>
          </div>
          <label className="block text-sm font-medium">
            {kind === "inspection" ? "Findings" : "Work performed"}
            <textarea
              required
              maxLength={4000}
              rows={4}
              className={input}
              value={findings}
              onChange={(event) => setFindings(event.target.value)}
            />
          </label>
          <label className="block text-sm font-medium">
            {kind === "inspection" ? "Recommended work" : "Checks and results"}
            <textarea
              required={kind === "inspection" && outcome === "completed"}
              maxLength={4000}
              rows={3}
              className={input}
              value={recommendations}
              onChange={(event) => setRecommendations(event.target.value)}
            />
          </label>
          <label className="block text-sm font-medium">
            Parts and materials
            <textarea
              maxLength={2000}
              rows={2}
              className={input}
              value={parts}
              onChange={(event) => setParts(event.target.value)}
            />
          </label>
          {existing.length > 0 && (
            <ul className="space-y-2">
              {existing.map((file) => (
                <li key={file.id} className="flex items-center justify-between gap-3 text-sm">
                  <a
                    href={file.contentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="truncate underline"
                  >
                    {file.filename}
                  </a>
                  <button
                    type="button"
                    className="text-red-700 underline"
                    onClick={() => setExisting(existing.filter((row) => row.id !== file.id))}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
          {draft ? (
            <MediaAttachments
              attachments={files}
              onAdd={(added) =>
                setFiles((previous) => [
                  ...previous,
                  ...added.map((file) => ({ ...file, id: crypto.randomUUID() })),
                ])
              }
              onRemove={(id) => void removeFile(id)}
            />
          ) : (
            <p className="text-sm">Save a draft to add photos or videos.</p>
          )}
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              className="rounded-lg border border-line px-4 py-2.5 text-sm font-semibold"
              onClick={() => void save(false)}
            >
              Save draft
            </button>
            <button className="rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white">
              Submit {kind} report
            </button>
          </div>
        </fieldset>
        {uploading && (
          <p role="status" className="text-sm">
            {progress || "Preparing files…"}{" "}
            <button type="button" className="underline" onClick={() => abort.current?.abort()}>
              Cancel upload
            </button>
          </p>
        )}
        {uploadError && (
          <p role="alert" className="text-sm text-red-700">
            {uploadError}
          </p>
        )}
        {work.status === "closed" && <p className="text-sm">This request is closed.</p>}
      </form>
    </section>
  );
}
