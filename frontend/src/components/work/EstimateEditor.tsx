import { useState } from "react";
import type { WorkEstimate, WorkServiceItem } from "@/types/work";
import { money } from "@/types/work";
import type { useWorkOperation } from "./useWorkOperation";
import { decimalCents } from "@/utils/estimateMoney";

const field = "w-full rounded border border-line bg-white px-3 py-2.5 text-sm";
export function EstimateEditor({
  draft,
  source,
  operation,
  services,
}: {
  draft?: WorkEstimate;
  source?: WorkEstimate;
  operation: ReturnType<typeof useWorkOperation>;
  services?: WorkServiceItem[];
}) {
  const initial = draft ?? source;
  const [scope, setScope] = useState(initial?.scope ?? ""),
    [notes, setNotes] = useState(initial?.notes ?? "");
  const [items, setItems] = useState(
    initial?.items?.map((item) => ({ ...item, price: (item.unitCents / 100).toFixed(2) })) ?? [
      { description: "", quantity: 1, price: "" },
    ],
  );
  const [parts, setParts] = useState(initial?.parts ?? []);
  const [error, setError] = useState("");
  const total = items.reduce((sum, item) => {
    try {
      return sum + decimalCents(item.price) * item.quantity;
    } catch {
      return sum;
    }
  }, 0);
  return (
    <form
      className="rounded-lg border border-line p-5"
      onSubmit={(event) => {
        event.preventDefault();
        setError("");
        try {
          const lines = items.map((item) => ({
            description: item.description,
            quantity: item.quantity,
            unitCents: decimalCents(item.price),
          }));
          if (total > 100000000)
            throw new Error("The estimate total exceeds the supported amount.");
          void operation.run({
            action: "estimate_save",
            ...(draft ? { id: draft.id, expectedVersion: draft.version } : {}),
            scope,
            notes,
            items: lines,
            parts: parts.map((part) => ({
              description: part.description,
              quantity: part.quantity,
              requestItemId: part.requestItemId ?? null,
            })),
          });
        } catch (cause) {
          setError((cause as Error).message);
        }
      }}
    >
      <h3 className="mb-4 text-lg">
        {draft ? "Edit estimate draft" : initial ? "Create revised estimate" : "Create estimate"}
      </h3>
      <fieldset disabled={operation.locked} className="space-y-4 disabled:opacity-60">
        <label className="block text-sm font-medium">
          Scope of work
          <textarea
            required
            maxLength={4000}
            rows={3}
            className={`${field} mt-2`}
            value={scope}
            onChange={(event) => setScope(event.target.value)}
          />
        </label>
        <div className="space-y-3">
          <h4 className="text-sm font-semibold">Services and labor</h4>
          {items.map((item, index) => (
            <div
              key={index}
              className="grid gap-2 rounded border border-line p-3 sm:grid-cols-[minmax(0,1fr)_80px_110px_auto]"
            >
              <label className="text-xs">
                Description
                <input
                  required
                  aria-label={`Line ${index + 1} description`}
                  maxLength={300}
                  className={`${field} mt-1`}
                  value={item.description}
                  onChange={(event) =>
                    setItems(
                      items.map((row, i) =>
                        i === index ? { ...row, description: event.target.value } : row,
                      ),
                    )
                  }
                />
              </label>
              <label className="text-xs">
                Quantity
                <input
                  type="number"
                  min={1}
                  max={1000}
                  required
                  className={`${field} mt-1`}
                  value={item.quantity}
                  onChange={(event) =>
                    setItems(
                      items.map((row, i) =>
                        i === index ? { ...row, quantity: Number(event.target.value) } : row,
                      ),
                    )
                  }
                />
              </label>
              <label className="text-xs">
                Unit price ($)
                <input
                  inputMode="decimal"
                  required
                  className={`${field} mt-1`}
                  value={item.price}
                  onChange={(event) =>
                    setItems(
                      items.map((row, i) =>
                        i === index ? { ...row, price: event.target.value } : row,
                      ),
                    )
                  }
                />
              </label>
              <button
                type="button"
                disabled={items.length === 1}
                className="self-end py-3 text-xs text-red-700 disabled:opacity-30"
                onClick={() => setItems(items.filter((_, i) => i !== index))}
              >
                Remove
              </button>
            </div>
          ))}
          <button
            type="button"
            disabled={items.length >= 50}
            className="text-sm font-semibold text-brand"
            onClick={() => setItems([...items, { description: "", quantity: 1, price: "" }])}
          >
            + Add service / labor line
          </button>
        </div>
        <div className="space-y-3 border-t border-line pt-4">
          <h4 className="text-sm font-semibold">Parts for the customer to provide</h4>
          {parts.map((part, index) => (
            <div key={index} className="flex flex-wrap gap-2">
              <input
                aria-label={`Part ${index + 1} description`}
                placeholder="Part description"
                required
                maxLength={300}
                className={`${field} min-w-0 flex-1`}
                value={part.description}
                onChange={(event) =>
                  setParts(
                    parts.map((row, i) =>
                      i === index ? { ...row, description: event.target.value } : row,
                    ),
                  )
                }
              />
              <input
                aria-label={`Part ${index + 1} quantity`}
                type="number"
                required
                min={1}
                max={1000}
                className={`${field} !w-20`}
                value={part.quantity}
                onChange={(event) =>
                  setParts(
                    parts.map((row, i) =>
                      i === index ? { ...row, quantity: Number(event.target.value) } : row,
                    ),
                  )
                }
              />
              <select
                aria-label={`Service for part ${index + 1}`}
                value={part.requestItemId ?? ""}
                className={`${field} min-w-0 sm:!w-auto`}
                onChange={(event) =>
                  setParts(
                    parts.map((row, i) =>
                      i === index ? { ...row, requestItemId: event.target.value || null } : row,
                    ),
                  )
                }
              >
                <option value="">All services (shared part)</option>
                {services?.map((service) => (
                  <option key={service.id} value={service.id}>
                    {service.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="text-sm text-red-700"
                onClick={() => setParts(parts.filter((_, i) => i !== index))}
              >
                Remove
              </button>
            </div>
          ))}
          <button
            type="button"
            disabled={parts.length >= 50}
            className="text-sm font-semibold text-brand"
            onClick={() => setParts([...parts, { description: "", quantity: 1 }])}
          >
            + Add required part
          </button>
        </div>
        <label className="block text-sm font-medium">
          Customer notes
          <textarea
            maxLength={2000}
            rows={2}
            className={`${field} mt-2`}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        </label>
        <p className="text-lg font-semibold text-navy">Estimate total: {money(total)}</p>
        <button className="rounded bg-navy px-4 py-2.5 text-sm font-semibold text-white">
          Save estimate draft
        </button>
      </fieldset>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {error}
        </p>
      )}
    </form>
  );
}
