import { useState } from "react";
import { inspectionToday } from "@/utils/inspectionDate";
import type { Appointment } from "@/types/assignments";

export function AppointmentForm({
  appointment,
  disabled,
  onSave,
}: {
  appointment?: Appointment;
  disabled: boolean;
  onSave: (visit: { inspectionDate: string }) => Promise<boolean>;
}) {
  const [date, setDate] = useState(appointment?.inspectionDate ?? "");
  const [error, setError] = useState("");
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        setError("");
        if (
          !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
          !Number.isFinite(Date.parse(`${date}T12:00:00Z`)) ||
          new Date(`${date}T12:00:00Z`).toISOString().slice(0, 10) !== date ||
          date < inspectionToday()
        ) {
          setError("Choose today or a future visit date.");
          return;
        }
        if ((await onSave({ inspectionDate: date })) && !appointment) setDate("");
      }}
      className="mt-4 space-y-4"
    >
      <fieldset disabled={disabled} className="min-w-0 space-y-4">
        <label className="block text-sm font-medium">
          Visit date
          <input
            required
            type="date"
            min={inspectionToday()}
            value={date}
            onChange={(event) => setDate(event.target.value)}
            className="mt-2 h-11 w-full rounded border border-line bg-white px-3 text-sm"
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <button className="rounded-lg bg-brand px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">
          {appointment ? "Save visit date" : "Schedule visit"}
        </button>
      </fieldset>
    </form>
  );
}
