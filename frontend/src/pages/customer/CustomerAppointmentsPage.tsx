import { useSearchParams } from "react-router-dom";
import type { Appointment } from "@/types/assignments";
import { CalendarVisitTrigger } from "@/components/customer/CalendarVisitTrigger";
import { TechnicianVisitCard } from "@/components/technician/TechnicianVisitCard";
import { useCustomerCalendar } from "@/components/customer/useCustomerCalendar";
import { CustomerLoadState } from "@/components/customer/CustomerLoadState";
import { CustomerAppointmentCalendar } from "@/components/customer/CustomerAppointmentCalendar";
import { useCustomerListPosition } from "@/components/customer/useCustomerListPosition";
import { CustomerAvatar } from "@/components/customer/CustomerAvatar";
import { Icon } from "@/components/common/Icon";
import {
  calendarMonth,
  monthRange,
  shiftCalendarMonth,
  visitColor,
  visitState,
} from "@/utils/customerCalendar";
import { inspectionToday, inspectionDateLabel } from "@/utils/inspectionDate";

export function CustomerAppointmentsPage({
  role = "customer",
}: {
  role?: "customer" | "technician";
}) {
  const [params, setParams] = useSearchParams();
  const month = calendarMonth(params.get("month") ?? params.get("from")?.slice(0, 7));
  const resource = useCustomerCalendar(month, role),
    visits = resource.appointments ?? [];
  const today = inspectionToday(),
    range = monthRange(month);
  const requestedDate = params.get("date");
  const selectedDate =
    requestedDate &&
    /^\d{4}-\d{2}-\d{2}$/.test(requestedDate) &&
    requestedDate >= range.from &&
    requestedDate <= range.to
      ? requestedDate
      : today.startsWith(month)
        ? today
        : (visits.find((visit) => visit.inspectionDate >= today && visitState(visit) === "Scheduled")
            ?.inspectionDate ??
          visits[0]?.inspectionDate ??
          range.from);
  const selected = visits.filter((visit) => visit.inspectionDate === selectedDate);
  const selectedVisit = selected.find((visit) => visit.id === params.get("visit")) ?? selected[0];
  const returning = useCustomerListPosition(Boolean(resource.appointments));
  const monthLabel = new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${month}-01T12:00:00Z`));
  function changeMonth(value: string, date?: string) {
    if (calendarMonth(value) !== value) return;
    const next = new URLSearchParams(params);
    for (const key of ["from", "to", "page", "date", "technicianId", "visit"]) next.delete(key);
    next.set("month", value);
    if (date) next.set("date", date);
    setParams(next);
  }
  function selectDate(date: string) {
    const next = new URLSearchParams(params);
    next.set("month", month);
    next.set("date", date);
    next.delete("visit");
    setParams(next, { replace: true });
  }
  function selectVisit(visit: Appointment) {
    const next = new URLSearchParams(params);
    next.set("month", visit.inspectionDate.slice(0, 7));
    next.set("date", visit.inspectionDate);
    next.set("visit", visit.id);
    setParams(next, { replace: true });
  }
  return (
    <div className="space-y-6">
      {role === "technician" && <h1 className="sr-only">My schedule</h1>}
      <div
        className={`grid items-start gap-6 ${role === "technician" ? "xl:grid-cols-[minmax(0,1fr)_340px]" : "xl:grid-cols-[minmax(0,1fr)_290px]"}`}
      >
        <section
          aria-label="Your visit calendar"
          aria-busy={!resource.appointments && !resource.error}
          className="min-w-0 overflow-hidden rounded-2xl border border-line bg-white shadow-sm"
        >
          {role === "customer" && <h1 className="sr-only">My appointments</h1>}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line p-4 sm:p-5">
            <h2 aria-live="polite" className="text-xl font-semibold">
              {monthLabel}
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <label className="sr-only" htmlFor="appointment-month">
                Choose month
              </label>
              <input
                id="appointment-month"
                key={month}
                type="month"
                min="1000-01"
                max="9999-12"
                defaultValue={month}
                placeholder="YYYY-MM"
                onChange={(event) => changeMonth(event.target.value)}
                onBlur={(event) => {
                  event.currentTarget.value = month;
                }}
                className="h-9 max-w-40 rounded-lg border border-line px-2 text-sm"
              />
              <button
                type="button"
                onClick={() => {
                  changeMonth(today.slice(0, 7), today);
                }}
                className="h-9 rounded-lg border border-line px-3 text-xs font-semibold hover:bg-slate-50"
              >
                Today
              </button>
              {[-1, 1].map((direction) => (
                <button
                  key={direction}
                  type="button"
                  aria-label={direction < 0 ? "Previous month" : "Next month"}
                  disabled={direction < 0 ? month === "1000-01" : month === "9999-12"}
                  onClick={() => changeMonth(shiftCalendarMonth(month, direction))}
                  className="flex size-9 items-center justify-center rounded-lg border border-line hover:bg-slate-50 disabled:opacity-40"
                >
                  <Icon name="chevron" className={`size-4 ${direction < 0 ? "rotate-180" : ""}`} />
                </button>
              ))}
            </div>
          </div>
          {!resource.appointments ? (
            <div className="p-5">
              <CustomerLoadState
                error={resource.error}
                retry={resource.reload}
                label="Loading your visit calendar…"
              />
            </div>
          ) : (
            <>
              <CustomerAppointmentCalendar
                onOpenVisit={selectVisit}
                role={role}
                month={month}
                selectedDate={selectedDate}
                visits={visits}
                onSelect={selectDate}
                from={returning.from}
                remember={returning.remember}
              />
              {!visits.length && (
                <p className="border-t border-line p-5 text-center text-sm text-slate-500">
                  No visits are scheduled this month.
                </p>
              )}
            </>
          )}
          <div className="flex flex-wrap items-center gap-4 border-t border-line bg-slate-50/60 px-5 py-4 text-xs text-slate-600">
            <span className="flex items-center gap-2">
              <span className="size-2 rounded-full bg-blue-600" />
              Scheduled visit
            </span>
            <span className="flex items-center gap-2">
              <span className="size-2 rounded-full bg-slate-400" />
              Ended / completed request
            </span>
            <span className="flex items-center gap-2">
              <span className="size-2 rounded-full bg-red-400" />
              Cancelled
            </span>
          </div>
        </section>
        {role === "technician" && selectedVisit ? (
          <TechnicianVisitCard
            key={selectedVisit.requestId}
            visit={selectedVisit}
            from={returning.from}
          />
        ) : (
          <aside
            aria-label="Selected date visits"
            className="space-y-4 rounded-2xl border border-line bg-white p-5"
          >
            <div className="border-b border-line pb-4">
              <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                Your day at a glance
              </p>
              <h2 className="mt-2 text-xl font-semibold">{inspectionDateLabel(selectedDate)}</h2>
              <p className="mt-1 text-xs text-slate-500">
                {resource.appointments
                  ? `${selected.length} ${selected.length === 1 ? "visit" : "visits"}${today === selectedDate ? " · Today" : ""}`
                  : resource.error
                    ? "Unavailable"
                    : "Loading visits…"}
              </p>
            </div>
            {resource.appointments ? (
              selected.length ? (
                <ul className="space-y-4">
                  {selected.map((visit) => (
                    <li key={visit.id} className="space-y-4 rounded-xl border border-line p-4">
                      <span
                        className={`inline-flex rounded-full border px-2 py-1 text-[11px] font-semibold ${visitColor(visitState(visit))}`}
                      >
                        {visitState(visit)}
                      </span>
                      <h3 className="text-base font-semibold leading-snug">
                        {visit.services?.join(" & ") || "Home service visit"}
                      </h3>
                      {role === "customer" && (
                        <div className="flex items-center gap-3">
                          <CustomerAvatar name={visit.technicianName} url={null} />
                          <div>
                            <p className="text-[11px] text-slate-500">Your technician</p>
                            <strong className="text-sm">{visit.technicianName}</strong>
                          </div>
                        </div>
                      )}
                      <p className="text-xs text-slate-500">
                        {visit.reference} · {visit.city}
                      </p>
                      <CalendarVisitTrigger
                        visit={visit}
                        role={role}
                        onOpen={selectVisit}
                        from={returning.from}
                        remember={returning.remember}
                        className="flex items-center justify-between gap-2 text-sm font-semibold text-brand"
                      >
                        {role === "technician" ? "View service request" : "View appointment"}{" "}
                        <Icon name="arrow" className="size-4" />
                      </CalendarVisitTrigger>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="py-3 text-sm leading-relaxed text-slate-500">
                  {selectedDate === today
                    ? "No visits scheduled for today. Select a marked day to see scheduled services."
                    : "No visits on this date. Select a marked day to see scheduled services."}
                </p>
              )
            ) : (
              <p className="text-sm text-slate-500">
                {resource.error
                  ? "Visit details are unavailable. Use Try again to reload."
                  : "Loading visits…"}
              </p>
            )}
            <p className="border-t border-line pt-4 text-xs leading-relaxed text-slate-500">
              {role === "technician"
                ? "Visit dates follow the property's schedule. Open the service request for location and customer contact details."
                : "Visit dates are shown as scheduled for your property. Contact our team for arrival details."}
            </p>
          </aside>
        )}
      </div>
    </div>
  );
}
