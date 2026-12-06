import { AuthNotice } from "@/components/auth/AuthNotice";
import { AdminTrendChart } from "./AdminTrendChart";
import { AdminServicePieChart } from "./AdminServicePieChart";
import type { useAdminAnalytics } from "./useAdminAnalytics";
import type { ReactNode } from "react";

export function AdminRequestAnalytics({
  resource,
  underPie,
  staffForm,
}: {
  resource: ReturnType<typeof useAdminAnalytics>;
  underPie?: ReactNode;
  staffForm?: ReactNode;
}) {
  const { analytics, error, preview, retry } = resource;
  return (
    <div
      className="mb-4 grid items-start gap-4 lg:grid-cols-2 2xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)_minmax(0,0.9fr)]"
      aria-busy={!preview && !analytics && !error}
    >
      <section className="min-w-0 rounded-xl border border-white bg-white/60 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold">Service request trends</h2>
          <span className="text-xs text-slate-600">Last 30 days · UTC</span>
        </div>
        {error ? (
          <AuthNotice tone="error" message={error}>
            <button type="button" onClick={retry} className="underline">
              Retry analytics
            </button>
          </AuthNotice>
        ) : analytics ? (
          <>
            <div className="mb-3 flex flex-wrap gap-6 text-xs text-slate-600">
              <span>
                New requests{" "}
                <strong className="ml-2 text-base text-navy">
                  {analytics.trend.reduce((sum, day) => sum + day.created, 0)}
                </strong>
              </span>
              <span>
                Closed requests{" "}
                <strong className="ml-2 text-base text-navy">
                  {analytics.trend.reduce((sum, day) => sum + day.closed, 0)}
                </strong>
              </span>
            </div>
            <AdminTrendChart trend={analytics.trend} />
          </>
        ) : (
          <p role="status" className="py-6 text-sm">
            {preview ? "Trends appear with real service activity." : "Loading request trends…"}
          </p>
        )}
      </section>
      <div className="min-w-0 space-y-4">
        <section className="min-w-0 rounded-xl border border-white bg-white/60 p-4">
          <h2 className="mb-4 text-base font-bold">Popular service types</h2>
          {error ? (
            <p className="py-6 text-sm">Service types are currently unavailable.</p>
          ) : analytics ? (
            <AdminServicePieChart services={analytics.services} />
          ) : (
            <p className="py-6 text-sm">
              {preview
                ? "Service popularity appears with real requests."
                : "Loading service types…"}
            </p>
          )}
        </section>
        {underPie}
      </div>
      {staffForm}
    </div>
  );
}
