import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, errorMessage, type Role } from "@/services/auth";
import type { Appointment } from "@/types/assignments";
import { inspectionDateLabel, inspectionToday } from "@/utils/inspectionDate";
import { DashboardHeader } from "./DashboardHeader";
import { AuthNotice } from "@/components/auth/AuthNotice";
import { TechnicianPicker } from "@/components/staff/TechnicianPicker";
import { AppointmentControls } from "@/components/staff/AppointmentControls";
import { useServiceOperation } from "@/components/staff/useServiceOperation";
import { OperationFeedback } from "@/components/staff/OperationFeedback";
import { StaffCalendarPage } from "@/pages/staff/StaffCalendarPage";

export function LiveAppointmentsPage({ role }: { role: Role }) {
  return role === "staff" ? <StaffCalendarPage /> : <AppointmentListPage role={role} />;
}

function AppointmentListPage({ role }: { role: Role }) {
  const [params] = useSearchParams();
  const [from, setFrom] = useState(() => inspectionToday());
  const [to, setTo] = useState(() =>
    new Date(Date.parse(`${inspectionToday()}T00:00:00Z`) + 6 * 86_400_000)
      .toISOString()
      .slice(0, 10),
  );
  const [technician, setTechnician] = useState(params.get("technicianId") ?? ""),
    [page, setPage] = useState(1),
    [retry, setRetry] = useState(0);
  const key = `${from}:${to}:${technician}:${page}:${retry}:${role}`;
  const [result, setResult] = useState<{
    key: string;
    appointments?: Appointment[];
    hasMore?: boolean;
    error?: string;
  } | null>(null);
  const operation = useServiceOperation(() => setRetry((value) => value + 1));
  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({
      from,
      to,
      page: String(page),
      ...(role === "staff" && technician ? { technicianId: technician } : {}),
    });
    api<{ appointments: Appointment[]; hasMore: boolean }>(`/${role}/appointments?${query}`)
      .then((data) => {
        if (!Array.isArray(data.appointments)) throw new Error("Appointments could not be loaded.");
        if (active) setResult({ key, ...data });
      })
      .catch((error) => {
        if (active) setResult({ key, error: errorMessage(error) });
      });
    return () => {
      active = false;
    };
  }, [from, to, page, technician, retry, role, key]);
  const current = result?.key === key ? result : null;
  return (
    <>
      <DashboardHeader
        title={
          role === "staff"
            ? "Inspection calendar"
            : role === "customer"
              ? "My appointments"
              : "My schedule"
        }
        description="Service visits and appointment updates."
      />
      {role === "staff" && (
        <OperationFeedback operation={operation} onRefresh={() => setRetry((value) => value + 1)} />
      )}
      <section className="rounded-xl border border-line bg-white p-5 sm:p-7">
        <div className="grid items-end gap-4 border-b border-line pb-5 sm:grid-cols-2">
          <label className="text-sm font-medium">
            From
            <input
              type="date"
              required
              value={from}
              onChange={(event) => {
                setFrom(event.target.value);
                setPage(1);
              }}
              className="mt-2 h-11 w-full rounded border border-line px-3"
            />
          </label>
          <label className="text-sm font-medium">
            Through
            <input
              type="date"
              required
              value={to}
              onChange={(event) => {
                setTo(event.target.value);
                setPage(1);
              }}
              className="mt-2 h-11 w-full rounded border border-line px-3"
            />
          </label>
          {role === "staff" && (
            <TechnicianPicker
              value={technician}
              onChange={(id) => {
                setTechnician(id);
                setPage(1);
              }}
              eligibleOnly={false}
              required={false}
            />
          )}
        </div>
        {current?.error ? (
          <AuthNotice tone="error" message={current.error} className="mt-5">
            <button
              type="button"
              onClick={() => setRetry((value) => value + 1)}
              className="font-semibold underline"
            >
              Retry appointments
            </button>
          </AuthNotice>
        ) : !current?.appointments ? (
          <p role="status" className="py-6 text-sm">
            Loading appointments…
          </p>
        ) : current.appointments.length ? (
          <div className="divide-y divide-line">
            {current.appointments.map((visit) => (
              <article key={visit.id} className="py-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <Link
                      to={`/${role}/${role === "technician" ? "jobs" : "requests"}/${visit.requestId}`}
                      className="font-semibold text-brand underline"
                    >
                      {visit.reference}
                    </Link>
                    <p className="mt-2 text-sm">
                      {visit.city} · {visit.technicianName}
                    </p>
                  </div>
                  <span className="rounded-full border border-line px-3 py-1 text-xs capitalize">
                    {visit.requestStatus === "closed" ? "Closed request" : visit.status}
                  </span>
                </div>
                <p className="mt-3 text-sm">
                  Visit date: {inspectionDateLabel(visit.inspectionDate)}
                </p>
                {role === "staff" &&
                  (visit.canManage ??
                    [
                      "under_review",
                      "assigned",
                      "inspection_scheduled",
                      "inspection_review",
                      "ready_for_estimate",
                    ].includes(visit.requestStatus ?? "under_review")) && (
                    <AppointmentControls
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
                  )}
              </article>
            ))}
          </div>
        ) : (
          <p className="py-8 text-sm text-muted">No service visits in this date range.</p>
        )}
        <div className="mt-5 flex items-center justify-between border-t border-line pt-5 text-sm">
          <button
            type="button"
            disabled={page === 1}
            onClick={() => setPage((value) => value - 1)}
            className="underline disabled:opacity-40"
          >
            Previous visits
          </button>
          <span>Page {page}</span>
          <button
            type="button"
            disabled={!current?.hasMore}
            onClick={() => setPage((value) => value + 1)}
            className="underline disabled:opacity-40"
          >
            More visits
          </button>
        </div>
      </section>
    </>
  );
}
