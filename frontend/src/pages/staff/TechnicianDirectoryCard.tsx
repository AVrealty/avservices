import { Link } from "react-router-dom";
import type { Technician } from "@/types/assignments";
import { UserAvatar } from "@/components/dashboard/UserAvatar";
import { Icon } from "@/components/common/Icon";
import { inspectionDateLabel } from "@/utils/inspectionDate";

export function TechnicianDirectoryCard({ technician }: { technician: Technician }) {
  const profile = technician.profile;
  return (
    <article className="min-w-0 overflow-hidden rounded-xl border border-line bg-white">
      <div className="p-5 sm:p-6">
        <div className="flex items-start gap-4">
          <UserAvatar name={technician.fullName} url={technician.avatarUrl} />
          <div className="min-w-0 flex-1">
            <h2 className="break-words text-lg">{technician.fullName}</h2>
            <span className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-green-800">
              <Icon name="check" className="size-3.5" />
              Verified technician
            </span>
          </div>
        </div>
        <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-line pt-4">
          <div>
            <dt className="text-xs text-muted">Active assignments</dt>
            <dd className="mt-1 text-xl font-semibold text-navy">{technician.activeAssignments}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Upcoming visits</dt>
            <dd className="mt-1 text-xl font-semibold text-navy">{technician.upcomingVisits}</dd>
          </div>
        </dl>
      </div>
      <div className="border-t border-line bg-slate-50/70 px-5 py-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm">Upcoming visits</h3>
          <Link
            to={`/staff/schedule?technicianId=${technician.id}`}
            className="inline-flex min-h-11 items-center justify-center rounded-lg bg-brand px-4 py-2.5 text-xs font-semibold text-white hover:bg-brand-dark"
          >
            View schedule
          </Link>
        </div>
        {!profile ? (
          <p className="py-3 text-sm">
            Visit details are unavailable. Open the schedule to check planned visits.
          </p>
        ) : profile.nextVisits.length ? (
          <ul className="divide-y divide-line">
            {profile.nextVisits.map((visit) => (
              <li key={visit.id}>
                <Link
                  to={`/staff/requests/${visit.requestId}`}
                  className="group flex min-h-16 items-center justify-between gap-3 rounded py-3"
                >
                  <div className="min-w-0">
                    <time
                      dateTime={visit.inspectionDate}
                      className="text-sm font-semibold text-navy"
                    >
                      {inspectionDateLabel(visit.inspectionDate)}
                    </time>
                    <p className="mt-1 break-words text-xs">
                      {visit.reference} · {visit.city}
                    </p>
                  </div>
                  <span className="inline-flex min-h-11 shrink-0 items-center rounded-lg bg-brand px-3 py-2 text-xs font-semibold text-white group-hover:bg-brand-dark">
                    View request
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-3 text-sm text-muted">No upcoming visits scheduled.</p>
        )}
        {profile && technician.upcomingVisits > profile.nextVisits.length && (
          <p className="mt-2 text-xs text-muted">
            Showing the next {profile.nextVisits.length} visits. View the schedule for all visits.
          </p>
        )}
      </div>
      <details className="border-t border-line px-5 sm:px-6">
        <summary className="my-4 min-h-11 cursor-pointer rounded-lg bg-brand px-4 py-3 text-sm font-semibold text-white hover:bg-brand-dark">
          View profile<span className="sr-only"> for {technician.fullName}</span>
        </summary>
        {profile ? (
          <div className="pb-6">
            <dl className="space-y-4 text-sm">
              <div className="rounded-lg bg-slate-50 p-4">
                <dt className="text-xs text-muted">Completed service requests</dt>
                <dd className="mt-1 text-2xl font-semibold text-navy">
                  {profile.completedRequests}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Email</dt>
                <dd className="mt-1 break-words">
                  <a className="text-brand underline" href={`mailto:${profile.email}`}>
                    {profile.email}
                  </a>
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Contact number</dt>
                <dd className="mt-1">
                  {profile.phone ? (
                    <a className="text-brand underline" href={`tel:${profile.phone}`}>
                      {profile.phone}
                    </a>
                  ) : (
                    "Not provided"
                  )}
                </dd>
              </div>
              {profile.secondaryPhone && (
                <div>
                  <dt className="text-xs text-muted">Secondary contact number</dt>
                  <dd className="mt-1">
                    <a className="text-brand underline" href={`tel:${profile.secondaryPhone}`}>
                      {profile.secondaryPhone}
                    </a>
                  </dd>
                </div>
              )}
            </dl>
            <p className="mt-4 text-xs text-muted">
              Completion totals count closed requests with an accepted completion report from this
              technician.
            </p>
          </div>
        ) : (
          <p className="pb-5 text-sm">
            Profile details are unavailable. Refresh the directory to try again.
          </p>
        )}
      </details>
    </article>
  );
}
