import { useState } from "react";
import type { SavedRequest } from "@/types/requests";
import { TechnicianPicker } from "./TechnicianPicker";

export function AssignmentForm({
  request,
  disabled,
  onAssign,
}: {
  request: SavedRequest;
  disabled: boolean;
  onAssign: (technicianId: string, ids: string[]) => Promise<boolean>;
}) {
  const [technician, setTechnician] = useState(""),
    [selected, setSelected] = useState<string[]>([]),
    [error, setError] = useState("");
  const covered = new Set(
    (request.assignments ?? [])
      .filter((group) => group.status === "active")
      .flatMap((group) => group.services.filter((item) => !item.releasedAt).map((item) => item.id)),
  );
  const beforeEstimate = [
    "under_review",
    "assigned",
    "inspection_scheduled",
    "inspection_review",
    "ready_for_estimate",
  ].includes(request.status);
  const available = request.items.filter(
    (item) =>
      !covered.has(item.id) &&
      (beforeEstimate || (item.inspectionRequired === false && !item.workStartedAt)),
  );
  if (!available.length || request.status === "submitted") return null;
  return (
    <form
      aria-label="Assign services"
      onSubmit={async (event) => {
        event.preventDefault();
        const ids = selected.filter((id) => available.some((item) => item.id === id));
        if (!ids.length) {
          setError("Choose at least one service type to assign.");
          return;
        }
        setError("");
        if (await onAssign(technician, ids)) {
          setTechnician("");
          setSelected([]);
        }
      }}
      className="rounded-lg border border-line bg-paper p-5"
    >
      <h3 className="mb-4 text-lg">Assign services</h3>
      <fieldset disabled={disabled} className="min-w-0 space-y-4">
        <TechnicianPicker value={technician} onChange={setTechnician} disabled={disabled} />
        <fieldset className="space-y-3">
          <legend className="mb-3 text-sm font-medium">Services to assign</legend>
          {available.map((item) => (
            <label key={item.id} className="flex items-center gap-3 text-sm">
              <input
                type="checkbox"
                checked={selected.includes(item.id)}
                onChange={(event) =>
                  setSelected((old) =>
                    event.target.checked ? [...old, item.id] : old.filter((id) => id !== item.id),
                  )
                }
                className="size-4 accent-brand"
              />
              {item.categoryName}
            </label>
          ))}
        </fieldset>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <button className="rounded-lg bg-brand px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">
          Assign technician
        </button>
      </fieldset>
    </form>
  );
}
