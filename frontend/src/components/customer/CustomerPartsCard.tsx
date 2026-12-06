import { useState } from "react";
import type { CustomerOverview } from "@/types/customer";
import type { WorkOperation } from "@/types/work";

export function CustomerPartsCard({
  overview,
  operation,
}: {
  overview: CustomerOverview;
  operation: WorkOperation;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const estimate = overview.currentEstimate;
  const pending =
    estimate?.status === "accepted" ? estimate.parts.filter((part) => !part.ready && part.id) : [];
  if (!estimate || !pending.length || overview.status === "closed") return null;
  return (
    <section
      className="rounded-xl border border-orange-200 bg-orange-50/50 p-5 sm:p-6"
      aria-label="Parts you need to confirm"
    >
      <h2 className="text-xl">Are your parts ready?</h2>
      <p className="mt-2 text-sm">
        Select the parts you have at the service address. You can confirm the remaining parts later.
      </p>
      <fieldset disabled={operation.locked} className="mt-5 space-y-3">
        {pending.map((part) => (
          <label
            key={part.id}
            className="flex items-start gap-3 rounded-lg border border-orange-100 bg-white p-3 text-sm"
          >
            <input
              type="checkbox"
              className="mt-1"
              checked={selected.includes(part.id!)}
              onChange={(event) =>
                setSelected((previous) =>
                  event.target.checked
                    ? [...previous, part.id!]
                    : previous.filter((id) => id !== part.id),
                )
              }
            />
            <span>
              <strong>{part.description}</strong> · Quantity {part.quantity}
              <span className="mt-1 block text-xs text-muted">
                {part.requestItemId
                  ? (overview.services.find((item) => item.id === part.requestItemId)?.name ??
                    "Service")
                  : "For all services in this request"}
              </span>
            </span>
          </label>
        ))}
        <button
          type="button"
          disabled={!selected.some((id) => pending.some((part) => part.id === id))}
          className="rounded-lg bg-brand px-5 py-3 text-sm font-semibold text-white disabled:opacity-40"
          onClick={() =>
            void operation.run({
              action: "parts_ready",
              id: estimate.id,
              expectedVersion: estimate.version,
              confirmed: true,
              partIds: selected.filter((id) => pending.some((part) => part.id === id)),
            })
          }
        >
          Confirm selected parts are ready
        </button>
      </fieldset>
    </section>
  );
}
