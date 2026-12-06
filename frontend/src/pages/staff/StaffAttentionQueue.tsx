import { Link } from "react-router-dom";
import type { StaffQueueRequest } from "./staffOverviewTypes";
import { requestStatusLabel } from "@/utils/requestLabels";

function nextAction(request: StaffQueueRequest) {
  if (request.status === "submitted") return "Review request";
  if (["inspection_review", "completion_review"].includes(request.status)) return "Review report";
  if (["ready_for_estimate", "estimate_changes_requested"].includes(request.status))
    return "Prepare estimate";
  if (request.status === "completion_issue_reported") return "Review issue";
  if (request.status === "ready_to_close") return "Review payment";
  if (request.status === "ready_for_repair") return "Review work readiness";
  return request.unassigned ? "Review assignment" : "Open request";
}

export function StaffAttentionQueue({
  rows,
  basePath,
}: {
  rows: StaffQueueRequest[];
  basePath: string;
}) {
  return (
    <section id="staff-attention" className="min-w-0 rounded-xl border border-line bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">Needs attention</h2>
        <Link
          to={`${basePath}/requests`}
          className="text-sm font-semibold text-brand hover:underline"
        >
          All requests
        </Link>
      </div>
      <p className="mt-1 text-xs">Up to eight requests, high priority first, then oldest.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {[
          ["estimates", "Estimates"],
          ["reviews", "Completion reviews"],
        ].map(([path, label]) => (
          <Link
            key={path}
            to={`${basePath}/${path}`}
            className="rounded-lg border border-white bg-white/70 px-3 py-2 text-xs font-medium hover:text-brand"
          >
            {label}
          </Link>
        ))}
      </div>
      {!rows.length ? (
        <p className="py-10 text-sm">No requests currently need staff review.</p>
      ) : (
        <ul className="mt-3 divide-y divide-slate-200/70">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="text-sm">{row.reference}</strong>
                  {row.priority === "high" && (
                    <span className="rounded-full bg-rose-100 px-2 py-1 text-[11px] font-semibold text-rose-800">
                      High priority
                    </span>
                  )}
                </div>
                <p className="mt-1 text-sm">
                  {row.customer} · {row.services.join(", ")}
                </p>
                <p className="mt-1 text-xs">
                  {requestStatusLabel(row.status)}
                  {row.unassigned ? " · No active technician assignment" : ""}
                </p>
              </div>
              <Link
                to={`${basePath}/requests/${row.id}`}
                className="inline-flex min-h-11 items-center rounded-lg bg-brand px-3 text-xs font-semibold text-white hover:bg-brand-dark"
              >
                {nextAction(row)}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
