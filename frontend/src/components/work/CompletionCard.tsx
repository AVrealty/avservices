import { useState } from "react";
import type { CustomerCompletion } from "@/types/work";
import type { WorkOperation } from "@/types/work";

export function CompletionCard({
  completion,
  operation,
  customer,
  closed,
}: {
  completion: CustomerCompletion;
  operation: WorkOperation;
  customer: boolean;
  closed: boolean;
}) {
  const [selected, setSelected] = useState<string[]>([]),
    [note, setNote] = useState("");
  const pending = completion.services.filter((service) => !service.decision),
    ids = selected.filter((id) => pending.some((service) => service.id === id));
  const respond = (decision: "confirmed" | "issue_reported") =>
    operation.run({
      action: "completion_respond",
      id: completion.id,
      expectedVersion: completion.version,
      requestItemIds: ids,
      decision,
      note: decision === "confirmed" ? "" : note,
    });
  return (
    <article className="rounded-lg border border-line p-5" aria-label="Completed service summary">
      <h3 className="text-lg">Completed work</h3>
      <p className="mt-1 text-xs">
        {completion.actualDate} · Revision {completion.revision}
      </p>
      <p className="mt-4 whitespace-pre-wrap break-words text-sm">{completion.summary}</p>
      {completion.attachments.length > 0 && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {completion.attachments.map((file) => (
            <figure key={file.id} className="overflow-hidden rounded border border-line">
              {file.kind === "image" ? (
                <img
                  loading="lazy"
                  className="h-48 w-full object-contain"
                  src={file.contentUrl}
                  alt={file.filename}
                />
              ) : (
                <video
                  controls
                  preload="metadata"
                  className="h-48 w-full"
                  src={file.contentUrl}
                  aria-label={file.filename}
                />
              )}
              <figcaption className="p-2 text-xs">{file.filename}</figcaption>
            </figure>
          ))}
        </div>
      )}
      <ul className="mt-4 space-y-3">
        {completion.services.map((service) => (
          <li key={service.id} className="rounded bg-slate-50 p-3 text-sm">
            {customer && !closed && !service.decision ? (
              <label className="flex items-center gap-3">
                <input
                  type="checkbox"
                  disabled={operation.locked}
                  checked={selected.includes(service.id)}
                  onChange={(event) =>
                    setSelected((previous) =>
                      event.target.checked
                        ? [...previous, service.id]
                        : previous.filter((id) => id !== service.id),
                    )
                  }
                />
                Review {service.name}
              </label>
            ) : (
              <strong>{service.name}</strong>
            )}
            {service.decision && (
              <p
                className={`mt-2 text-xs font-medium ${service.decision === "confirmed" ? "text-green-800" : "text-orange-800"}`}
              >
                {service.decision === "confirmed"
                  ? "Completion confirmed"
                  : "Issue reported — our team will follow up"}
              </p>
            )}
            {service.note && <p className="mt-2 whitespace-pre-wrap break-words">{service.note}</p>}
          </li>
        ))}
      </ul>
      {customer && !closed && pending.length > 0 && (
        <form
          className="mt-5 space-y-4 border-t border-line pt-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (ids.length) void respond("issue_reported");
          }}
        >
          <fieldset disabled={operation.locked} className="space-y-4">
            <button
              type="button"
              disabled={!ids.length}
              className="rounded bg-brand px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-40"
              onClick={() => void respond("confirmed")}
            >
              Confirm completion
            </button>
            <label className="block text-sm font-medium">
              What needs attention?
              <textarea
                required
                maxLength={2000}
                rows={3}
                className="mt-2 w-full rounded border border-line p-3"
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </label>
            <button
              disabled={!ids.length}
              className="rounded border border-orange-300 px-4 py-2.5 text-sm font-semibold text-orange-900 disabled:opacity-40"
            >
              Report an issue
            </button>
          </fieldset>
        </form>
      )}
    </article>
  );
}
