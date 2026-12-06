import { Link } from "react-router-dom";
import type { useAdminAnalytics } from "./useAdminAnalytics";

export function AdminServicePulse({
  resource,
  basePath,
  previewTotal,
}: {
  resource: ReturnType<typeof useAdminAnalytics>;
  basePath: string;
  previewTotal: number;
}) {
  return (
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] bg-linear-to-br from-[#12305d] to-[#294771] px-4 py-3 text-white">
      <div>
        <h2 className="text-sm font-semibold">Service activity</h2>
        <div className="mt-1 flex items-center gap-2">
          <strong className="text-2xl">
            {resource.preview ? previewTotal : (resource.counts?.total ?? "—")}
          </strong>
          <span className="text-xs text-blue-100">total requests</span>
        </div>
      </div>
      <Link
        to={`${basePath}/requests`}
        className="inline-flex min-h-11 items-center rounded-lg bg-brand px-3 text-xs font-semibold text-white hover:bg-brand-dark"
      >
        View requests
      </Link>
    </section>
  );
}
