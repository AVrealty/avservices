import { Link } from "react-router-dom";
import { Icon } from "@/components/common/Icon";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import type { SavedRequestSummary } from "@/types/requests";
import { requestStatusLabel } from "@/utils/requestLabels";
import { inspectionDateLabel } from "@/utils/inspectionDate";

export function TechnicianJobCard({ request }: { request: SavedRequestSummary }) {
  const names = [...new Set(request.services.map((service) => service.categoryName))];
  return (
    <Link
      to={`/technician/jobs/${request.id}`}
      className="group grid min-w-0 gap-5 rounded-xl border border-line bg-white p-5 transition-colors hover:border-slate-400 focus-visible:outline-2 focus-visible:outline-brand sm:p-6 lg:grid-cols-[minmax(0,1fr)_250px]"
    >
      <div className="min-w-0">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <StatusBadge status={requestStatusLabel(request.status)} />
          {request.priority === "high" && (
            <span className="rounded-full border border-orange-200 bg-orange-50 px-2.5 py-1 text-xs font-medium text-orange-900">
              High priority
            </span>
          )}
        </div>
        <h3 className="break-words text-xl font-semibold group-hover:text-brand">
          {names.join(" & ") || "Home service"}
        </h3>
        <p className="mt-2 text-sm">
          {request.reference} · {request.itemCount}{" "}
          {request.itemCount === 1 ? "service" : "services"}
        </p>
        <div className="mt-4 flex items-center gap-2 text-sm text-muted">
          <Icon name="pin" className="size-4" />
          <span className="break-words">{request.city}</span>
        </div>
      </div>
      <div className="flex flex-col justify-between gap-4 border-t border-line pt-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6">
        <div className="rounded-lg bg-slate-50 p-3">
          <span className="flex items-center gap-2 text-xs font-medium text-muted">
            <Icon name="calendar" className="size-4" />
            {request.status === "closed" ? "Job completed" : "Next visit"}
          </span>
          <strong className="mt-2 block text-sm">
            {request.status === "closed"
              ? "All work completed"
              : request.nextVisit
                ? inspectionDateLabel(request.nextVisit.inspectionDate)
                : "Not scheduled yet"}
          </strong>
        </div>
        <span className="flex min-h-12 items-center justify-between gap-2 rounded-lg bg-brand px-4 py-3 text-sm font-semibold text-white group-hover:bg-brand-dark">
          View service request <Icon name="arrow" className="size-4" />
        </span>
      </div>
    </Link>
  );
}
