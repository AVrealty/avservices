import { Link } from "react-router-dom";
import { requestStatusLabel } from "@/utils/requestLabels";
import type { StaffOverviewData } from "./staffOverviewTypes";

export function StaffRecentRequests({
  rows,
  basePath,
}: {
  rows: StaffOverviewData["recent"];
  basePath: string;
}) {
  return (
    <section className="min-w-0 rounded-xl border border-line bg-white p-5">
      <div className="flex justify-between gap-3">
        <h2 className="text-base font-bold">Recent service requests</h2>
        <Link to={`${basePath}/requests`} className="text-xs font-semibold text-brand">
          View all
        </Link>
      </div>
      <ul className="mt-3 divide-y divide-slate-200/70">
        {rows.map((row) => (
          <li key={row.id}>
            <Link
              to={`${basePath}/requests/${row.id}`}
              className="block rounded-lg py-3 hover:bg-white/70"
            >
              <div className="flex flex-wrap justify-between gap-2">
                <strong className="text-sm">{row.reference}</strong>
                <span className="text-xs text-slate-600">{requestStatusLabel(row.status)}</span>
              </div>
              <p className="mt-1 text-xs">
                {row.customer} · {row.services.join(", ")}
              </p>
            </Link>
          </li>
        ))}
      </ul>
      {!rows.length && <p className="py-6 text-sm">No service requests yet.</p>}
    </section>
  );
}
