import { Link, useSearchParams } from "react-router-dom";
import { Icon } from "@/components/common/Icon";
import { AuthNotice } from "@/components/auth/AuthNotice";
import { TechnicianPicker } from "@/components/staff/TechnicianPicker";
import { useServiceOperation } from "@/components/staff/useServiceOperation";
import { OperationFeedback } from "@/components/staff/OperationFeedback";
import {
  calendarDays,
  calendarMonth,
  monthRange,
  shiftCalendarMonth,
} from "@/utils/customerCalendar";
import { inspectionDateLabel, inspectionToday } from "@/utils/inspectionDate";
import { useStaffCalendar } from "./useStaffCalendar";
import { StaffCalendarVisit, calendarAction } from "./StaffCalendarVisit";

export function StaffCalendarPage() {
  const [params, setParams] = useSearchParams();
  const today = inspectionToday();
  const month = calendarMonth(params.get("month"));
  const days = calendarDays(month);
  const requestedDate = params.get("date");
  const selected =
    requestedDate && days.includes(requestedDate)
      ? requestedDate
      : month === today.slice(0, 7)
        ? today
        : monthRange(month).from;
  const technicianId = params.get("technicianId") ?? "";
  const { current, technician, refresh, loadMore } = useStaffCalendar(month, technicianId);
  const operation = useServiceOperation(refresh);
  const visits = current?.visits;
  const selectedVisits = visits?.filter((visit) => visit.inspectionDate === selected) ?? [];
  const monthLabel = new Date(`${month}-01T12:00:00Z`).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  function navigate(nextMonth: string, date?: string) {
    const next = new URLSearchParams(params);
    next.set("month", nextMonth);
    next.set("date", date ?? (nextMonth === today.slice(0, 7) ? today : `${nextMonth}-01`));
    setParams(next);
  }
  function chooseTechnician(id: string) {
    const next = new URLSearchParams(params);
    if (id) next.set("technicianId", id);
    else next.delete("technicianId");
    setParams(next);
  }
  const actionScope =
    "[&_button]:min-h-11 [&_button]:rounded-lg [&_button]:bg-brand [&_button]:px-3 [&_button]:py-2 [&_button]:text-white [&_button]:no-underline [&_button:hover]:bg-brand-dark";
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl">Service calendar</h1>
          <p className="mt-1 text-sm">
            {technicianId ? (technician?.name ?? "Selected technician") : "All technicians"} ·
            Central Time
          </p>
        </div>
        <Link to="/staff/dashboard#staff-calendar" className={calendarAction}>
          Back to overview
        </Link>
      </div>
      <div className={`${actionScope} mb-4`}>
        <OperationFeedback operation={operation} onRefresh={refresh} />
      </div>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <section
          aria-label="Service visit calendar"
          className="min-w-0 overflow-hidden rounded-xl border border-line bg-white"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line p-4 sm:p-5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Previous month"
                onClick={() => navigate(shiftCalendarMonth(month, -1))}
                className={calendarAction}
              >
                <Icon name="chevron" className="size-4 rotate-180" />
              </button>
              <h2 aria-live="polite" className="min-w-36 text-center text-lg sm:min-w-44">
                {monthLabel}
              </h2>
              <button
                type="button"
                aria-label="Next month"
                onClick={() => navigate(shiftCalendarMonth(month, 1))}
                className={calendarAction}
              >
                <Icon name="chevron" className="size-4" />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => navigate(today.slice(0, 7), today)}
                className={calendarAction}
              >
                Today
              </button>
              <button type="button" onClick={refresh} className={calendarAction}>
                Refresh visits
              </button>
            </div>
          </div>
          <div className="border-b border-line px-4 py-3 sm:px-5">
            <details>
              <summary className={`${calendarAction} w-fit cursor-pointer`}>
                Filter by technician
              </summary>
              <div className={`${actionScope} mt-4 max-w-lg`}>
                <TechnicianPicker
                  value={technicianId}
                  onChange={chooseTechnician}
                  eligibleOnly={false}
                  required={false}
                />
              </div>
            </details>
            {technicianId && (
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <p className="text-sm font-medium">
                  Showing only {technician?.name ?? "the selected technician"}
                </p>
                <button
                  type="button"
                  className={calendarAction}
                  onClick={() => chooseTechnician("")}
                >
                  Show all technicians
                </button>
              </div>
            )}
            {technicianId && technician?.error && (
              <p role="status" className="mt-2 text-xs text-muted">
                {technician.error} The schedule remains filtered to the selected technician.
              </p>
            )}
          </div>
          {current?.error && (
            <AuthNotice tone="error" message={current.error} className="m-4">
              <button type="button" onClick={refresh} className={calendarAction}>
                Retry visits
              </button>
            </AuthNotice>
          )}
          {!current && (
            <p role="status" className="px-5 py-3 text-sm">
              Loading visits…
            </p>
          )}
          {current?.partial && (
            <div role="status" className="m-4 rounded-lg bg-amber-50 p-4">
              <p className="mb-3 text-sm">
                This is a partial month. Load more to include the remaining visits.
              </p>
              <button type="button" className={calendarAction} onClick={loadMore}>
                Load more visits
              </button>
            </div>
          )}
          <div className="grid grid-cols-7 border-b border-line bg-slate-50/80 text-center text-xs font-medium text-muted">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
              <span key={day} className="py-3">
                {day}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-7" aria-label="Choose a visit date" aria-busy={!current}>
            {days.map((date, index) => {
              if (!date)
                return (
                  <div
                    key={`empty-${index}`}
                    aria-hidden="true"
                    className="min-h-24 border-r border-b border-line bg-slate-50/70 sm:min-h-32 xl:min-h-[max(120px,calc((100dvh-340px)/6))]"
                  />
                );
              const dayVisits = visits?.filter((visit) => visit.inspectionDate === date) ?? [];
              const active = selected === date;
              return (
                <button
                  key={date}
                  type="button"
                  onClick={() => navigate(month, date)}
                  aria-pressed={active}
                  aria-current={date === today ? "date" : undefined}
                  aria-label={`${inspectionDateLabel(date)}${visits ? `, ${dayVisits.length} visits` : ", visits unavailable"}`}
                  className={`flex min-h-24 min-w-0 flex-col border-r border-b border-line p-1.5 text-left transition-colors focus-visible:relative focus-visible:z-10 focus-visible:-outline-offset-2 sm:min-h-32 sm:p-2 xl:min-h-[max(120px,calc((100dvh-340px)/6))] ${active ? "bg-brand text-white" : "bg-white/40 text-navy hover:bg-red-50"}`}
                >
                  <span
                    className={`mb-2 flex size-7 items-center justify-center rounded-full text-sm font-semibold ${date === today && !active ? "bg-brand text-white" : ""}`}
                  >
                    {Number(date.slice(-2))}
                  </span>
                  <span className="block w-full min-w-0 space-y-1">
                    {dayVisits.slice(0, 2).map((visit) => (
                      <span
                        key={visit.id}
                        className={`block rounded px-1.5 py-1 text-[11px] leading-snug ${active ? "bg-white/15 text-white" : "bg-slate-100 text-navy"} ${visit.status === "cancelled" ? "line-through opacity-60" : ""}`}
                      >
                        <span
                          className="block truncate font-semibold"
                          title={visit.services?.join(" & ") || visit.reference}
                        >
                          {visit.services?.join(" & ") || visit.reference}
                        </span>
                        <span className="hidden truncate sm:block">{visit.reference}</span>
                      </span>
                    ))}
                    {dayVisits.length > 2 && (
                      <span className="block text-[11px] font-medium">
                        +{dayVisits.length - 2} more
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="px-5 py-3 text-xs">
            Select a date to see its visits. Crossed-out visits are cancelled.
          </p>
        </section>
        <aside
          aria-label="Visits for selected date"
          className="min-w-0 space-y-4 xl:sticky xl:top-5"
        >
          <div className="rounded-xl border border-line bg-white p-5">
            <h2 className="text-lg">{inspectionDateLabel(selected)}</h2>
            <p aria-live="polite" className="mt-1 text-sm">
              {visits
                ? `${selectedVisits.length} ${selectedVisits.length === 1 ? "visit" : "visits"}${current?.partial ? " loaded" : ""}`
                : "Visit details"}
            </p>
          </div>
          {current?.error ? (
            <p className="rounded-xl border border-line bg-white p-5 text-sm">
              Visit details could not be loaded. Retry the calendar.
            </p>
          ) : !visits ? (
            <p role="status" className="rounded-xl border border-line bg-white p-5 text-sm">
              Loading visits…
            </p>
          ) : selectedVisits.length ? (
            selectedVisits.map((visit) => (
              <StaffCalendarVisit key={visit.id} visit={visit} operation={operation} />
            ))
          ) : (
            <div className="rounded-xl border border-line bg-white p-5">
              <Icon name="calendar" className="mb-3 size-6 text-brand" />
              <h3 className="text-base">No visits {current?.partial ? "loaded" : "scheduled"}</h3>
              <p className="mt-2 text-sm">
                {current?.partial
                  ? "Load the remaining visits to check this date."
                  : "Choose another date to view its service visits."}
              </p>
            </div>
          )}
        </aside>
      </div>
    </>
  );
}
