import { Link } from "react-router-dom";
import { Icon } from "@/components/common/Icon";
import { LiveRequestList } from "@/components/dashboard/LiveRequestList";
import { useCustomerResource } from "@/components/customer/useCustomerResource";
import { LoadingProgress } from "@/components/common/LoadingProgress";
import { AuthNotice } from "@/components/auth/AuthNotice";
import type { RequestCounts } from "@/types/requests";

export function CustomerRequestsPage() {
  const resource = useCustomerResource<RequestCounts>("/customer/request-summary");
  const counts = resource.data;
  const visit = counts?.nextVisit;
  const date = visit ? new Date(`${visit.inspectionDate}T12:00:00Z`) : null;
  const datePart = (options: Intl.DateTimeFormatOptions) =>
    date ? new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(date) : "";
  return (
    <div className="space-y-7 sm:space-y-8">
      {resource.refreshing && <LoadingProgress />}
      {resource.error && <AuthNotice tone="error" message={resource.error} />}
      <section
        aria-label="Request overview"
        aria-busy={resource.refreshing || (!counts && !resource.error)}
        className="grid grid-cols-2 gap-y-5 rounded-xl border border-line bg-white py-5 shadow-[0_4px_16px_#10203308] md:grid-cols-[repeat(4,minmax(0,1fr))_auto]"
      >
        <h1 className="sr-only">My requests</h1>
        {[
          {
            label: "Total requests",
            value: counts?.total,
            icon: "layers",
            tone: "bg-blue-50 text-blue-800",
          },
          {
            label: "Visit scheduled",
            value: counts?.scheduled,
            icon: "calendar",
            tone: "bg-blue-50 text-blue-800",
          },
          {
            label: "Under review",
            value: counts?.reviewing ?? counts?.underReview,
            icon: "clock",
            tone: "bg-amber-50 text-amber-600",
          },
          {
            label: "Completed",
            value: counts?.completed,
            icon: "check",
            tone: "bg-green-50 text-green-700",
          },
        ].map((item, index) => (
          <div
            key={item.label}
            className={`flex items-center gap-3 px-4 sm:gap-5 sm:px-7 ${index ? "md:border-l md:border-line" : ""}`}
          >
            <span
              className={`flex size-11 shrink-0 items-center justify-center rounded-xl sm:size-12 ${item.tone}`}
            >
              <Icon name={item.icon} className="size-7" />
            </span>
            <div>
              <strong className="block text-2xl leading-none font-bold sm:text-3xl">
                {item.value ?? "—"}
              </strong>
              <p className="mt-1 text-xs text-slate-600 sm:text-sm">{item.label}</p>
            </div>
          </div>
        ))}
        <button
          type="button"
          onClick={resource.reload}
          aria-label="Refresh request overview"
          title="Refresh stats and next visit"
          disabled={resource.refreshing || (!counts && !resource.error)}
          className="col-span-2 mx-4 flex size-10 items-center justify-center justify-self-end rounded-full text-slate-500 transition-colors hover:bg-slate-100 hover:text-brand focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-40 md:col-span-1 md:self-center"
        >
          <Icon
            name="refresh"
            className={`size-5 ${resource.refreshing || (!counts && !resource.error) ? "motion-safe:animate-spin" : ""}`}
          />
        </button>
      </section>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_290px] xl:grid-cols-[minmax(0,1fr)_310px]">
        <LiveRequestList role="customer" counts={counts ?? undefined} />
        <aside
          aria-label="Request help and appointments"
          className="grid gap-6 sm:grid-cols-2 lg:grid-cols-1 lg:pt-2"
        >
          <section className="rounded-xl bg-gradient-to-br from-[#203346] to-[#0e1b2b] p-6 text-white shadow-lg shadow-slate-900/10">
            <h2 className="flex items-center gap-3 text-xl font-semibold">
              <Icon name="calendar" className="size-7" />
              Your next visit
            </h2>
            {visit ? (
              <>
                <p className="mt-5 text-sm">{visit.services.join(" & ") || "Home service"}</p>
                <div className="my-5 flex items-center gap-5">
                  <strong className="text-6xl leading-none font-bold">
                    {datePart({ day: "2-digit" })}
                  </strong>
                  <p className="border-l border-white/40 pl-5 text-base leading-tight">
                    {datePart({ weekday: "long" })}
                    <span className="mt-1 block">
                      {datePart({ month: "long", year: "numeric" })}
                    </span>
                  </p>
                </div>
                <p className="text-xs text-slate-300">
                  Visit date confirmed. Contact our team for arrival details.
                </p>
                <Link
                  to={`/customer/appointments/${visit.id}`}
                  className="mt-5 flex items-center justify-between border-t border-white/40 pt-4 text-sm font-semibold"
                >
                  Appointment details <Icon name="arrow" className="size-5" />
                </Link>
              </>
            ) : (
              <>
                <p className="mt-5 text-sm leading-relaxed text-slate-200">
                  {resource.error
                    ? "Your next visit could not be loaded."
                    : !counts
                      ? "Loading your next visit…"
                      : "No upcoming visits scheduled. We’ll keep you updated here."}
                </p>
                <Link
                  to="/customer/appointments"
                  className="mt-5 flex items-center justify-between border-t border-white/30 pt-4 text-sm font-semibold"
                >
                  View appointments <Icon name="arrow" className="size-5" />
                </Link>
              </>
            )}
          </section>
          <section className="rounded-xl border border-line bg-white p-6 shadow-[0_4px_16px_#10203305]">
            <div className="flex items-start gap-4">
              <Icon name="headset" className="mt-1 size-8 text-brand" />
              <h2 className="text-xl leading-tight font-bold">
                A little help, whenever you need it.
              </h2>
            </div>
            <p className="my-5 text-sm leading-relaxed text-slate-600">
              Contact our team for updates or questions.
            </p>
            <Link
              to="/contact"
              className="block rounded-lg border border-brand px-4 py-3 text-center text-sm font-semibold text-brand hover:bg-red-50"
            >
              Contact support
            </Link>
          </section>
        </aside>
      </div>
    </div>
  );
}
