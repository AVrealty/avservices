import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "@/components/common/Icon";
import { api, errorMessage } from "@/services/auth";
import { inspectionDateLabel, inspectionToday } from "@/utils/inspectionDate";
import type { Appointment } from "@/types/assignments";

export function StaffOverviewCalendar({
  basePath,
  preview = false,
}: {
  basePath: string;
  preview?: boolean;
}) {
  const today = inspectionToday();
  const [selected, setSelected] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    visits?: Appointment[];
    partial?: boolean;
    error?: string;
  } | null>(null);
  const key = `${month}:${retry}`;
  const first = new Date(`${month}-01T12:00:00Z`);
  const year = first.getUTCFullYear();
  const monthIndex = first.getUTCMonth();
  const days = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  useEffect(() => {
    if (preview) return;
    let active = true;
    async function load() {
      const visits: Appointment[] = [];
      for (let page = 1; page <= 20; page += 1) {
        const query = new URLSearchParams({
          from: `${month}-01`,
          to: `${month}-${String(days).padStart(2, "0")}`,
          page: String(page),
          limit: "50",
        });
        const response = await api<{ appointments: Appointment[]; hasMore: boolean }>(
          `/staff/appointments?${query}`,
        );
        if (!active) return;
        if (!Array.isArray(response.appointments)) throw new Error("Visits could not be loaded.");
        visits.push(
          ...response.appointments.filter(
            (visit) =>
              visit.status === "scheduled" &&
              visit.assignmentStatus === "active" &&
              visit.requestStatus !== "closed",
          ),
        );
        if (!response.hasMore || page === 20) {
          setResult({ key, visits, partial: response.hasMore });
          return;
        }
      }
    }
    void load().catch((error) => {
      if (active) setResult({ key, error: errorMessage(error) });
    });
    return () => {
      active = false;
    };
  }, [key, month, days, preview]);
  const current = result?.key === key ? result : null;
  const visits = preview ? [] : current?.visits;
  const selectedVisits = visits?.filter((visit) => visit.inspectionDate === selected) ?? [];
  function moveMonth(offset: number) {
    const next = new Date(Date.UTC(year, monthIndex + offset, 1, 12)).toISOString().slice(0, 7);
    setMonth(next);
    setSelected(next === today.slice(0, 7) ? today : `${next}-01`);
  }
  return (
    <section id="staff-calendar" className="min-w-0 rounded-xl border border-line bg-white p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">Service calendar</h2>
        <Link
          to={`${basePath}/calendar?${new URLSearchParams({ month, date: selected })}`}
          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-brand px-4 py-2.5 text-center text-xs font-semibold text-white hover:bg-brand-dark"
        >
          View full calendar
        </Link>
      </div>
      <div className="mt-4 flex items-center justify-between">
        <button
          type="button"
          aria-label="Previous month"
          onClick={() => moveMonth(-1)}
          className="grid size-11 place-items-center rounded-lg bg-brand text-white hover:bg-brand-dark"
        >
          <Icon name="chevron" className="size-4 rotate-180" />
        </button>
        <h3 aria-live="polite" className="text-sm font-semibold">
          {first.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })}
        </h3>
        <button
          type="button"
          aria-label="Next month"
          onClick={() => moveMonth(1)}
          className="grid size-11 place-items-center rounded-lg bg-brand text-white hover:bg-brand-dark"
        >
          <Icon name="chevron" className="size-4" />
        </button>
      </div>
      <div className="grid grid-cols-7 text-center text-xs text-slate-500">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
          <span key={day} className="py-2">
            {day}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1" aria-label="Choose a visit date">
        {Array.from({ length: first.getUTCDay() }, (_, index) => (
          <span key={`empty-${index}`} />
        ))}
        {Array.from({ length: days }, (_, index) => {
          const date = `${month}-${String(index + 1).padStart(2, "0")}`;
          const count = visits?.filter((visit) => visit.inspectionDate === date).length ?? 0;
          return (
            <button
              key={date}
              type="button"
              aria-pressed={selected === date}
              aria-current={date === today ? "date" : undefined}
              aria-label={`${inspectionDateLabel(date)}${visits ? `, ${count} scheduled visits` : ""}`}
              onClick={() => setSelected(date)}
              className={`relative flex min-h-11 flex-col items-center justify-center rounded-lg text-sm ${selected === date ? "bg-brand font-semibold text-white" : date === today ? "bg-blue-100 font-semibold text-blue-900" : "hover:bg-white"}`}
            >
              {index + 1}
              {count > 0 && (
                <span
                  className={`absolute bottom-1 h-1 w-1 rounded-full ${selected === date ? "bg-white" : "bg-brand"}`}
                />
              )}
            </button>
          );
        })}
      </div>
      <div className="mt-4 flex items-center justify-between border-t border-slate-200/70 pt-4">
        <h3 className="text-sm font-semibold">{inspectionDateLabel(selected)}</h3>
        <button
          type="button"
          onClick={() => {
            setMonth(today.slice(0, 7));
            setSelected(today);
          }}
          className="min-h-11 rounded-lg bg-brand px-4 text-xs font-semibold text-white hover:bg-brand-dark"
        >
          Today
        </button>
      </div>
      {current?.error ? (
        <div role="alert">
          <p className="text-sm">{current.error}</p>
          <button
            type="button"
            onClick={() => setRetry((value) => value + 1)}
            className="mt-2 min-h-11 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark"
          >
            Retry visits
          </button>
        </div>
      ) : !visits ? (
        <p role="status" className="py-4 text-sm">
          Loading visits…
        </p>
      ) : preview ? (
        <p className="py-4 text-sm">Scheduled visits appear here when signed in.</p>
      ) : (
        <>
          {current?.partial && (
            <p className="mb-3 text-xs text-amber-900">
              Showing a partial month. Open the full calendar to see all visits.
            </p>
          )}
          {selectedVisits.length ? (
            <ul className="max-h-64 divide-y divide-slate-200/70 overflow-y-auto pr-2">
              {selectedVisits.map((visit) => (
                <li key={visit.id}>
                  <Link
                    to={`${basePath}/requests/${visit.requestId}`}
                    className="block rounded-lg py-3 hover:bg-white/60"
                  >
                    <div className="flex justify-between gap-2">
                      <strong className="text-sm">{visit.reference}</strong>
                      <span className="text-xs text-slate-600">Scheduled</span>
                    </div>
                    <p className="mt-1 text-sm">{visit.technicianName}</p>
                    <p className="mt-1 text-xs">
                      {visit.services?.join(", ") || "Service visit"} · {visit.city}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-4 text-sm">
              {current?.partial
                ? "No visits in the loaded records for this date."
                : "No scheduled visits on this date."}
            </p>
          )}
        </>
      )}
    </section>
  );
}
