import { Link, useLocation } from "react-router-dom";
import { useCustomerResource } from "@/components/customer/useCustomerResource";
import { LoadingProgress } from "@/components/common/LoadingProgress";
import { CustomerLoadState } from "@/components/customer/CustomerLoadState";
import { CustomerAvatar } from "@/components/customer/CustomerAvatar";
import { Icon } from "@/components/common/Icon";
import type { CustomerAppointment } from "@/types/customer";
import { inspectionDateLabel, inspectionToday } from "@/utils/inspectionDate";

export function CustomerAppointmentPage({ id }: { id: string }) {
  const location = useLocation();
  const back =
    typeof location.state?.from === "string" &&
    /^\/customer\/appointments(?:\?|$)/.test(location.state.from)
      ? location.state.from
      : "/customer/appointments";
  const resource = useCustomerResource<CustomerAppointment>(`/customer/appointments/${id}`),
    data = resource.data;
  const cancelled = data?.status === "cancelled",
    complete = data?.requestStatus === "closed",
    ended = data?.assignmentStatus === "ended";
  const status = cancelled
    ? "Cancelled visit"
    : complete
      ? "Completed request"
      : ended
        ? "Assignment ended"
        : data && data.inspectionDate < inspectionToday()
          ? "Earlier scheduled visit"
          : "Scheduled visit";
  const tone = cancelled
    ? "border-red-200 bg-red-50 text-red-800"
    : complete
      ? "border-green-200 bg-green-50 text-green-800"
      : ended
        ? "border-slate-200 bg-slate-100 text-slate-600"
        : "border-blue-200 bg-blue-50 text-blue-800";
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      {resource.refreshing && <LoadingProgress />}
      {data && resource.error && (
        <CustomerLoadState error={resource.error} retry={resource.reload} />
      )}
      <Link
        to={back}
        state={{ restoreList: true }}
        aria-label="Back to appointments"
        className="inline-flex items-center gap-2 rounded-lg border border-line bg-white px-4 py-2.5 text-sm font-semibold text-navy transition-colors hover:bg-slate-50"
      >
        <Icon name="arrow" className="size-4 rotate-180" />
        Back
      </Link>
      {!data ? (
        <CustomerLoadState
          error={resource.error}
          retry={resource.reload}
          label="Loading your appointment…"
        />
      ) : (
        <>
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
            <div className="space-y-5">
              <section
                aria-label="Visit details"
                className="overflow-hidden rounded-2xl border border-line bg-white shadow-sm"
              >
                <h1 className="sr-only">Your service visit</h1>
                <div className="border-b border-line bg-slate-50/60 p-6 sm:p-7">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${tone}`}
                  >
                    <Icon
                      name={complete ? "check" : cancelled ? "close" : "calendar"}
                      className="size-3.5"
                    />
                    {status}
                  </span>
                  <div className="mt-5 flex items-center gap-4">
                    <span className="flex size-14 shrink-0 items-center justify-center rounded-xl border border-line bg-white text-brand">
                      <Icon name="calendar" className="size-7" />
                    </span>
                    <div>
                      <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
                        {inspectionDateLabel(data.inspectionDate)}
                      </h2>
                      <p className="mt-1 text-sm text-slate-500">
                        {new Intl.DateTimeFormat("en-US", {
                          weekday: "long",
                          timeZone: "UTC",
                        }).format(new Date(`${data.inspectionDate}T12:00:00Z`))}
                      </p>
                    </div>
                  </div>
                </div>
                <div className="p-6 sm:p-7">
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <h3 className="text-base font-semibold">Services for this visit</h3>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                      {data.services.length}
                    </span>
                  </div>
                  <ul className="space-y-2">
                    {data.services.map((service) => (
                      <li
                        key={service.id}
                        className="flex items-center gap-3 rounded-xl border border-line px-4 py-3 text-sm font-medium"
                      >
                        <Icon name="tool" className="size-4 text-slate-500" />
                        {service.name}
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
              <section
                aria-label="Service address"
                className="rounded-2xl border border-line bg-white p-6 shadow-sm sm:p-7"
              >
                <div className="flex items-start gap-4">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
                    <Icon name="pin" className="size-5" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="font-semibold">Service address</h2>
                    <address className="mt-2 text-sm leading-relaxed text-slate-600 not-italic">
                      {data.address.streetAddress}
                      <br />
                      {data.address.city}, {data.address.stateCode} {data.address.postalCode}
                    </address>
                    <a
                      href={`https://www.openstreetmap.org/?mlat=${data.address.latitude}&mlon=${data.address.longitude}#map=17/${data.address.latitude}/${data.address.longitude}`}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-brand"
                    >
                      View location on map <Icon name="diagonal" className="size-4" />
                    </a>
                  </div>
                </div>
              </section>
              <Link
                to={`/customer/requests/${data.requestId}`}
                className="flex items-center justify-between rounded-xl border border-line bg-white px-5 py-4 text-sm font-semibold text-brand hover:bg-slate-50"
              >
                View service progress <Icon name="arrow" className="size-4" />
              </Link>
            </div>
            <aside
              aria-label="Technician contact"
              className="overflow-hidden rounded-2xl border border-line bg-white shadow-sm"
            >
              <div className="border-b border-line p-6">
                <p className="mb-4 text-xs font-semibold tracking-wider text-slate-500 uppercase">
                  Your technician
                </p>
                <div className="flex items-center gap-3">
                  <CustomerAvatar name={data.technician.name} url={data.technician.avatarUrl} />
                  <div className="min-w-0">
                    <h2 className="break-words text-lg leading-snug font-semibold">
                      {data.technician.name}
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">Assigned to this visit</p>
                  </div>
                </div>
              </div>
              <div className="space-y-4 p-6">
                <p className="text-sm leading-relaxed text-slate-600">
                  Contact your technician about this visit using the details below.
                </p>
                {data.technician.phone ? (
                  <a
                    href={`tel:${data.technician.phone}`}
                    className="flex items-center gap-3 rounded-xl border border-line p-3 transition-colors hover:border-brand hover:bg-red-50/40"
                  >
                    <Icon name="phone" className="size-5 text-brand" />
                    <span className="min-w-0">
                      <span className="block text-[11px] text-slate-500">Call technician</span>
                      <strong className="block break-words text-sm font-semibold">
                        {data.technician.phone}
                      </strong>
                    </span>
                  </a>
                ) : (
                  <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-500">
                    Phone number not provided.
                  </p>
                )}
                {data.technician.email ? (
                  <a
                    href={`mailto:${data.technician.email}`}
                    className="flex items-center gap-3 rounded-xl border border-line p-3 transition-colors hover:border-brand hover:bg-red-50/40"
                  >
                    <Icon name="mail" className="size-5 text-brand" />
                    <span className="min-w-0">
                      <span className="block text-[11px] text-slate-500">Email technician</span>
                      <strong className="block break-all text-sm font-semibold">
                        {data.technician.email}
                      </strong>
                    </span>
                  </a>
                ) : (
                  <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-500">
                    Email address not provided.
                  </p>
                )}
                <div className="border-t border-line pt-4">
                  <p className="text-xs leading-relaxed text-slate-500">
                    For scheduling changes or other questions, our team can help.
                  </p>
                  <Link
                    to="/contact"
                    className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-brand"
                  >
                    <Icon name="headset" className="size-4" />
                    Ask our team about this visit
                  </Link>
                </div>
              </div>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
