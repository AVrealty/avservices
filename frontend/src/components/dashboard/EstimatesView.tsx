import { Link } from "react-router-dom";
import type { WorkspaceProps } from "@/types/dashboard";
import { DashboardHeader } from "./DashboardHeader";
import { EmptyState } from "./EmptyState";
import { StatusBadge } from "./StatusBadge";
import { formatMoney } from "@/utils/formatMoney";

export function EstimatesView({ user, data, basePath }: WorkspaceProps) {
  const estimates = data.requests.filter((record) => record.estimate);
  return (
    <>
      <DashboardHeader
        title="Estimates"
        description={
          user.role === "customer"
            ? "Review the proposed work and labor before a repair goes ahead."
            : "Keep estimates, revisions, and customer responses connected to each request."
        }
      />
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {estimates.map((record) => (
          <Link
            key={record.id}
            to={`${basePath}/requests/${record.id}`}
            className="rounded-xl border border-line bg-white p-6 hover:border-slate-400"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-muted">
                {record.estimate!.reference} · Revision {record.estimate!.revision}
              </span>
              <StatusBadge status={record.status} />
            </div>
            <h2 className="mt-5 text-xl">{record.title}</h2>
            <p className="mt-2 text-sm">
              {record.id} · {record.city}
            </p>
            <div className="mt-6 flex items-end justify-between border-t border-line pt-5">
              <div>
                <span className="block text-xs text-muted">Proposed labor</span>
                <strong className="mt-1 block text-2xl font-semibold">
                  {formatMoney(record.estimate!.labor)}
                </strong>
              </div>
              <span className="text-sm font-medium text-brand">Review estimate →</span>
            </div>
          </Link>
        ))}
      </div>
      {!estimates.length && (
        <div className="rounded-xl border border-line bg-white">
          <EmptyState
            title="No estimates to display"
            description="Estimates will appear here once inspections and estimate preparation are available."
            icon="document"
          />
        </div>
      )}
    </>
  );
}
