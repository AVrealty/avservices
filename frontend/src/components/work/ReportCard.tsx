import { useState } from "react";
import type { WorkReport } from "@/types/work";
import type { Role } from "@/services/auth";
import type { useWorkOperation } from "./useWorkOperation";
import { StatusBadge } from "@/components/dashboard/StatusBadge";

export function ReportCard({
  report,
  role,
  reviewable,
  operation,
}: {
  report: WorkReport;
  role: Role;
  reviewable: boolean;
  operation: ReturnType<typeof useWorkOperation>;
}) {
  const [note, setNote] = useState("");
  const [summary, setSummary] = useState(report.customerSummary ?? ""),
    [shared, setShared] = useState<string[]>([]);
  const shareable =
    role === "staff" &&
    report.kind === "completion" &&
    (reviewable || (report.status === "accepted" && !report.customerSummary));
  return (
    <article className="rounded-lg border border-line p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base capitalize">
          {report.kind} report · Revision {report.revision}
        </h3>
        <StatusBadge status={report.status.replaceAll("_", " ")} />
      </div>
      <p className="mt-2 text-xs">
        {report.authorName} · {report.actualDate} ·{" "}
        {report.outcome === "unable" ? "Unable to complete" : "Completed"}
      </p>
      <p className="mt-2 text-xs">{report.services.map((service) => service.name).join(", ")}</p>
      <dl className="mt-4 space-y-4 text-sm">
        {[
          ["Findings / work performed", report.findings],
          ["Recommended work / results", report.recommendations],
          ["Parts and materials", report.parts],
          ["Staff feedback", report.reviewNote],
        ]
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label}>
              <dt className="font-semibold text-navy">{label}</dt>
              <dd className="mt-1 whitespace-pre-wrap break-words">{value}</dd>
            </div>
          ))}
      </dl>
      {report.customerSummary && (
        <div className="mt-4 rounded bg-blue-50 p-3 text-sm">
          <strong className="text-navy">Shared completion summary</strong>
          <p className="mt-1 whitespace-pre-wrap">{report.customerSummary}</p>
        </div>
      )}
      {(report.customerResponses ?? []).map((response) => (
        <div
          key={response.requestItemId}
          className={`mt-4 rounded p-3 text-sm ${response.decision === "confirmed" ? "bg-green-50 text-green-900" : "bg-orange-50 text-orange-900"}`}
        >
          <strong>
            {report.services.find((service) => service.id === response.requestItemId)?.name ??
              "Service"}
            {" · "}
            {response.decision === "confirmed"
              ? "Customer confirmed completion"
              : "Customer reported an issue"}
          </strong>
          {response.note && <p className="mt-1 whitespace-pre-wrap break-words">{response.note}</p>}
        </div>
      ))}
      {report.attachments.length > 0 && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {report.attachments.map((file) => (
            <figure key={file.id} className="overflow-hidden rounded border border-line">
              {file.kind === "image" ? (
                <img
                  loading="lazy"
                  src={file.contentUrl}
                  alt={file.filename}
                  className="h-44 w-full object-contain"
                />
              ) : (
                <video
                  src={file.contentUrl}
                  controls
                  preload="metadata"
                  aria-label={file.filename}
                  className="h-44 w-full"
                />
              )}
              <figcaption className="p-2 text-xs">
                <a
                  href={file.contentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="break-words underline"
                >
                  {file.filename}
                </a>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
      {shareable && (
        <fieldset
          disabled={operation.locked}
          className="mt-5 space-y-3 rounded border border-line p-4"
        >
          <label className="block text-sm font-medium">
            Completion summary for the customer
            <textarea
              rows={3}
              maxLength={2000}
              value={summary}
              onChange={(event) => setSummary(event.target.value)}
              className="mt-2 w-full rounded border border-line p-3"
            />
          </label>
          {report.attachments.map((file) => (
            <label key={file.id} className="flex items-center gap-3 text-sm">
              <input
                type="checkbox"
                checked={shared.includes(file.id)}
                onChange={(event) =>
                  setShared((previous) =>
                    event.target.checked
                      ? [...previous, file.id]
                      : previous.filter((id) => id !== file.id),
                  )
                }
              />
              Share {file.filename} with the customer
            </label>
          ))}
          {report.status === "accepted" && (
            <button
              type="button"
              disabled={!summary.trim()}
              className="rounded bg-navy px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-40"
              onClick={() =>
                void operation.run({
                  action: "completion_share",
                  id: report.id,
                  expectedVersion: report.version,
                  customerSummary: summary,
                  sharedAttachmentIds: shared,
                })
              }
            >
              Share completion summary
            </button>
          )}
        </fieldset>
      )}
      {role === "staff" && reviewable && (
        <form
          className="mt-5 space-y-3 border-t border-line pt-4"
          onSubmit={(event) => {
            event.preventDefault();
            void operation.run({
              action: "report_review",
              id: report.id,
              expectedVersion: report.version,
              decision: "changes_requested",
              note,
            });
          }}
        >
          <fieldset disabled={operation.locked} className="space-y-3">
            <label className="block text-sm font-medium">
              Review note
              <textarea
                className="mt-2 w-full rounded border border-line p-3"
                rows={2}
                maxLength={2000}
                required
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </label>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={
                  report.outcome === "unable" || (report.kind === "completion" && !summary.trim())
                }
                className="rounded bg-navy px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-40"
                onClick={() =>
                  void operation.run({
                    action: "report_review",
                    id: report.id,
                    expectedVersion: report.version,
                    decision: "accept",
                    note,
                    ...(report.kind === "completion"
                      ? { customerSummary: summary, sharedAttachmentIds: shared }
                      : {}),
                  })
                }
              >
                Accept report
              </button>
              <button className="rounded border border-orange-300 px-4 py-2.5 text-sm font-semibold text-orange-900">
                Request changes
              </button>
            </div>
          </fieldset>
        </form>
      )}
    </article>
  );
}
