import { Link, useSearchParams } from "react-router-dom";
import { AuthNotice } from "@/components/auth/AuthNotice";
import { OperationFeedback } from "@/components/staff/OperationFeedback";
import { useServiceOperation } from "@/components/staff/useServiceOperation";
import { calendarMonth, shiftCalendarMonth } from "@/utils/customerCalendar";
import { inspectionDateLabel, inspectionToday } from "@/utils/inspectionDate";
import { useStaffCalendar } from "./useStaffCalendar";
import { StaffCalendarVisit, calendarAction } from "./StaffCalendarVisit";

export function StaffTechnicianSchedulePage() {
  const [params] = useSearchParams();
  const technicianId = params.get("technicianId");
  if (!technicianId) {
    return (
      <section className="rounded-xl border border-line bg-white p-6">
        <h1 className="text-xl">Technician schedule</h1>
        <p className="my-4">Choose a technician to view their schedule.</p>
        <Link to="/staff/technicians" className={calendarAction}>
          View technicians
        </Link>
      </section>
    );
  }
  return <TechnicianSchedule key={technicianId} technicianId={technicianId} />;
}

function TechnicianSchedule({ technicianId }: { technicianId: string }) {
  const [params, setParams] = useSearchParams();
  const month = calendarMonth(params.get("month"));
  const { current, technician, refresh, loadMore } = useStaffCalendar(month, technicianId);
  const operation = useServiceOperation(refresh);
  const dates = [...new Set(current?.visits?.map((visit) => visit.inspectionDate) ?? [])].sort();
  const monthLabel = new Date(`${month}-01T12:00:00Z`).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  function changeMonth(value: string) {
    const next = new URLSearchParams(params);
    next.set("month", value);
    setParams(next);
  }
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl">
            {technician?.name ? `${technician.name} — schedule` : "Technician schedule"}
          </h1>
          <p className="mt-2 text-sm">Service visits for this technician only · Central Time</p>
        </div>
        <Link to="/staff/technicians" className={calendarAction}>
          Back to technicians
        </Link>
      </div>
      <section
        aria-label="Schedule month"
        className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-white p-5"
      >
        <h2 aria-live="polite" className="text-xl">
          {monthLabel}
        </h2>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={calendarAction}
            onClick={() => changeMonth(shiftCalendarMonth(month, -1))}
          >
            Previous month
          </button>
          <button
            type="button"
            className={calendarAction}
            onClick={() => changeMonth(inspectionToday().slice(0, 7))}
          >
            This month
          </button>
          <button
            type="button"
            className={calendarAction}
            onClick={() => changeMonth(shiftCalendarMonth(month, 1))}
          >
            Next month
          </button>
          <button type="button" className={calendarAction} onClick={refresh}>
            Refresh visits
          </button>
        </div>
      </section>
      <div className="mb-4 [&_button]:min-h-11 [&_button]:rounded-lg [&_button]:bg-brand [&_button]:px-4 [&_button]:text-white">
        <OperationFeedback operation={operation} onRefresh={refresh} />
      </div>
      {technician?.error && (
        <p role="status" className="mb-4 text-sm">
          {technician.error} Visits remain filtered to the selected technician.
        </p>
      )}
      {current?.error ? (
        <AuthNotice tone="error" message={current.error}>
          <button type="button" className={calendarAction} onClick={refresh}>
            Retry schedule
          </button>
        </AuthNotice>
      ) : !current?.visits ? (
        <p role="status">Loading technician schedule…</p>
      ) : (
        <>
          {current.partial && (
            <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-5">
              <p className="mb-3 text-sm">Some visits have not been loaded yet.</p>
              <button type="button" onClick={loadMore} className={calendarAction}>
                Load more visits
              </button>
            </div>
          )}
          {dates.length ? (
            <div className="space-y-7">
              {dates.map((date) => (
                <section
                  key={date}
                  aria-label={inspectionDateLabel(date)}
                  className="grid gap-4 lg:grid-cols-[180px_minmax(0,1fr)]"
                >
                  <div className="border-t-2 border-brand pt-3">
                    <h2 className="text-lg">{inspectionDateLabel(date)}</h2>
                    <p className="mt-1 text-sm">
                      {new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", {
                        weekday: "long",
                        timeZone: "UTC",
                      })}
                    </p>
                  </div>
                  <div className="grid items-start gap-4 md:grid-cols-2">
                    {current.visits
                      ?.filter((visit) => visit.inspectionDate === date)
                      .map((visit) => (
                        <StaffCalendarVisit key={visit.id} visit={visit} operation={operation} />
                      ))}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <section className="rounded-xl border border-line bg-white p-8">
              <h2 className="text-lg">
                No visits {current.partial ? "loaded" : "scheduled"} this month
              </h2>
              <p className="mt-2 text-sm">
                {current.partial
                  ? "Load more visits to see the rest of this technician’s schedule."
                  : "Choose another month to view this technician’s visits."}
              </p>
            </section>
          )}
        </>
      )}
    </>
  );
}
