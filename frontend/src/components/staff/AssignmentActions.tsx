import { useState } from "react";
import type { Assignment } from "@/types/assignments";
import { TechnicianPicker } from "./TechnicianPicker";
import { AppointmentForm } from "./AppointmentForm";
import { AuthNotice } from "@/components/auth/AuthNotice";

type InspectionVisit = { inspectionDate: string };
export function AssignmentActions({
  assignment,
  disabled,
  onReassign,
  onEnd,
  onSchedule,
  canChangeAssignment = true,
}: {
  assignment: Assignment;
  disabled: boolean;
  onReassign: (technicianId: string, ids: string[]) => Promise<boolean>;
  onEnd: () => Promise<boolean>;
  onSchedule: (visit: InspectionVisit) => Promise<boolean>;
  canChangeAssignment?: boolean;
}) {
  const [mode, setMode] = useState<"reassign" | "end" | "schedule" | null>(null);
  const [technician, setTechnician] = useState(""),
    [selected, setSelected] = useState<string[]>([]),
    [error, setError] = useState("");
  return (
    <div className="mt-5 border-t border-line pt-4">
      <div className="flex flex-wrap gap-3 text-sm">
        {canChangeAssignment && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => setMode(mode === "reassign" ? null : "reassign")}
            className="rounded border border-line px-3 py-2 font-medium disabled:opacity-50"
          >
            Reassign services
          </button>
        )}
        <button
          type="button"
          disabled={disabled || assignment.technician.eligible === false}
          onClick={() => setMode(mode === "schedule" ? null : "schedule")}
          className="rounded border border-line px-3 py-2 font-medium disabled:opacity-50"
        >
          Plan visit
        </button>
        {canChangeAssignment && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => setMode(mode === "end" ? null : "end")}
            className="px-2 py-2 font-medium text-red-700 underline disabled:opacity-50"
          >
            End assignment
          </button>
        )}
      </div>
      {canChangeAssignment && mode === "end" && (
        <AuthNotice
          inline
          tone="warning"
          className="mt-4"
          message="End this assignment and cancel its upcoming visits? The technician will lose access when no assigned services remain."
        >
          <button
            type="button"
            disabled={disabled}
            onClick={async () => {
              if (await onEnd()) setMode(null);
            }}
            className="mr-4 font-semibold underline"
          >
            Confirm end assignment
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => setMode(null)}
            className="underline"
          >
            Keep assignment
          </button>
        </AuthNotice>
      )}
      {mode === "schedule" && (
        <AppointmentForm
          disabled={disabled}
          onSave={async (times) => {
            const saved = await onSchedule(times);
            if (saved) setMode(null);
            return saved;
          }}
        />
      )}
      {canChangeAssignment && mode === "reassign" && (
        <form
          aria-label="Reassign services"
          className="mt-4 space-y-4"
          onSubmit={async (event) => {
            event.preventDefault();
            const ids = selected.filter((id) =>
              assignment.services.some((item) => item.id === id && !item.releasedAt),
            );
            if (!ids.length) {
              setError("Choose at least one service type to reassign.");
              return;
            }
            setError("");
            if (await onReassign(technician, ids)) {
              setMode(null);
              setSelected([]);
              setTechnician("");
            }
          }}
        >
          <fieldset disabled={disabled} className="min-w-0 space-y-4">
            <TechnicianPicker value={technician} onChange={setTechnician} disabled={disabled} />
            <fieldset className="space-y-3">
              <legend className="mb-3 text-sm font-medium">Services to reassign</legend>
              {assignment.services
                .filter((item) => !item.releasedAt)
                .map((item) => (
                  <label key={item.id} className="flex items-center gap-3 text-sm">
                    <input
                      type="checkbox"
                      className="size-4 accent-brand"
                      checked={selected.includes(item.id)}
                      onChange={(event) =>
                        setSelected((old) =>
                          event.target.checked
                            ? [...old, item.id]
                            : old.filter((id) => id !== item.id),
                        )
                      }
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
              Save reassignment
            </button>
          </fieldset>
        </form>
      )}
    </div>
  );
}
