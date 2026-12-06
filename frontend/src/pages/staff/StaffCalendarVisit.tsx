import { Link } from "react-router-dom";
import type { Appointment } from "@/types/assignments";
import { AppointmentControls } from "@/components/staff/AppointmentControls";
import type { useServiceOperation } from "@/components/staff/useServiceOperation";
import { inspectionDateLabel } from "@/utils/inspectionDate";

export const calendarAction =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50";

export function StaffCalendarVisit({
  visit,
  operation,
}: {
  visit: Appointment;
  operation: ReturnType<typeof useServiceOperation>;
}) {
  const canManage =
    visit.canManage ??
    [
      "under_review",
      "assigned",
      "inspection_scheduled",
      "inspection_review",
      "ready_for_estimate",
    ].includes(visit.requestStatus ?? "under_review");
  const status =
    visit.status === "cancelled"
      ? "Cancelled"
      : visit.requestStatus === "closed"
        ? "Closed request"
        : visit.assignmentStatus === "ended"
          ? "Assignment ended"
          : "Scheduled";
  return (
    <article className="rounded-xl border border-line bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-muted">{visit.reference}</span>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-navy">{status}</span>
      </div>
      <h3 className="mt-3 break-words text-base">
        {visit.services?.join(" & ") || "Service visit"}
      </h3>
      <dl className="mt-4 space-y-3 text-sm">
        <div>
          <dt className="text-xs text-muted">Technician</dt>
          <dd className="mt-1 break-words font-medium">{visit.technicianName}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Location</dt>
          <dd className="mt-1">{visit.city}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Visit date</dt>
          <dd className="mt-1">{inspectionDateLabel(visit.inspectionDate)}</dd>
        </div>
      </dl>
      <Link to={`/staff/requests/${visit.requestId}`} className={`${calendarAction} mt-5 w-full`}>
        View request
      </Link>
      {canManage && (
        <div className="[&_button]:min-h-11 [&_button]:rounded-lg [&_button]:bg-brand [&_button]:px-3 [&_button]:py-2 [&_button]:text-white [&_button]:no-underline [&_button:hover]:bg-brand-dark">
          <AppointmentControls
            key={`${visit.id}:${visit.version}`}
            appointment={visit}
            disabled={operation.locked}
            onReschedule={(times) =>
              operation.perform(`/staff/appointments/${visit.id}/reschedule`, {
                ...times,
                expectedRequestVersion: visit.requestVersion,
                expectedVersion: visit.version,
              })
            }
            onCancel={() =>
              operation.perform(`/staff/appointments/${visit.id}/cancel`, {
                expectedRequestVersion: visit.requestVersion,
                expectedVersion: visit.version,
              })
            }
          />
        </div>
      )}
    </article>
  );
}
