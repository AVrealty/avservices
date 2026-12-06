import { useState } from "react";
import type { Appointment } from "@/types/assignments";
import { AppointmentForm } from "./AppointmentForm";
import { AuthNotice } from "@/components/auth/AuthNotice";

export function AppointmentControls({
  appointment,
  disabled,
  onReschedule,
  onCancel,
}: {
  appointment: Appointment;
  disabled: boolean;
  onReschedule: (visit: { inspectionDate: string }) => Promise<boolean>;
  onCancel: () => Promise<boolean>;
}) {
  const [mode, setMode] = useState<"edit" | "cancel" | null>(null);
  if (
    appointment.status !== "scheduled" ||
    appointment.assignmentStatus === "ended" ||
    appointment.canManage === false
  )
    return null;
  return (
    <div className="mt-3">
      <div className="flex flex-wrap gap-4 text-xs">
        <button
          type="button"
          disabled={disabled}
          onClick={() => setMode(mode === "edit" ? null : "edit")}
          className="font-semibold text-brand underline disabled:opacity-50"
        >
          Reschedule
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => setMode(mode === "cancel" ? null : "cancel")}
          className="font-semibold text-red-700 underline disabled:opacity-50"
        >
          Cancel visit
        </button>
      </div>
      {mode === "edit" && (
        <AppointmentForm
          appointment={appointment}
          disabled={disabled}
          onSave={async (times) => {
            const saved = await onReschedule(times);
            if (saved) setMode(null);
            return saved;
          }}
        />
      )}
      {mode === "cancel" && (
        <AuthNotice
          inline
          tone="warning"
          message="Cancel this planned service visit?"
          className="mt-3"
        >
          <button
            type="button"
            disabled={disabled}
            onClick={async () => {
              if (await onCancel()) setMode(null);
            }}
            className="mr-4 font-semibold underline"
          >
            Confirm cancel visit
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => setMode(null)}
            className="underline"
          >
            Keep visit
          </button>
        </AuthNotice>
      )}
    </div>
  );
}
