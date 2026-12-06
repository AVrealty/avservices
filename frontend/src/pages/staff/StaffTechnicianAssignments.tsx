import { Link } from "react-router-dom";
import { UserAvatar } from "@/components/dashboard/UserAvatar";
import type { StaffOverviewData } from "./staffOverviewTypes";

export function StaffTechnicianAssignments({
  technicians,
  basePath,
}: {
  technicians: StaffOverviewData["technicians"];
  basePath: string;
}) {
  return (
    <section className="min-w-0 rounded-xl border border-line bg-white p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-bold">Technician assignments</h2>
        <Link to={`${basePath}/technicians`} className="text-xs font-semibold text-brand">
          View all
        </Link>
      </div>
      <ul className="mt-4 space-y-3">
        {technicians.map((technician) => (
          <li key={technician.id} className="rounded-xl border border-slate-200/70 bg-white/50 p-4">
            <div className="flex items-center gap-3">
              <UserAvatar name={technician.fullName} url={technician.avatarUrl} small />
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-semibold">{technician.fullName}</h3>
                <p className="mt-1 text-xs">
                  {technician.requests.length} open{" "}
                  {technician.requests.length === 1 ? "request" : "requests"}
                </p>
              </div>
              <div className="shrink-0 rounded-lg bg-blue-900/5 px-3 py-2 text-center">
                <strong className="block text-xl text-blue-900">{technician.count}</strong>
                <span className="text-xs text-slate-600">
                  active {technician.count === 1 ? "assignment" : "assignments"}
                </span>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2" aria-label="Assigned requests">
              {technician.requests.slice(0, 3).map((request) => (
                <Link
                  key={request.id}
                  to={`${basePath}/requests/${request.id}`}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold hover:border-brand hover:text-brand focus-visible:outline-2 focus-visible:outline-brand"
                >
                  {request.reference}
                </Link>
              ))}
              {technician.requests.length > 3 && (
                <span className="self-center text-xs text-slate-500">
                  +{technician.requests.length - 3} more
                </span>
              )}
            </div>
            <Link
              to={`${basePath}/schedule?technicianId=${technician.id}`}
              className="mt-3 inline-flex min-h-11 items-center gap-2 text-xs font-semibold text-brand focus-visible:outline-2 focus-visible:outline-brand"
            >
              View schedule <span aria-hidden="true">→</span>
            </Link>
          </li>
        ))}
      </ul>
      {!technicians.length && <p className="py-6 text-sm">No active technician assignments.</p>}
    </section>
  );
}
