import { useEffect, useState } from "react";
import { api, errorMessage } from "@/services/auth";
import { AuthNotice } from "@/components/auth/AuthNotice";
import { Icon } from "@/components/common/Icon";
import type { WorkspaceProps } from "@/types/dashboard";
import type { StaffOverviewData } from "./staffOverviewTypes";
import { StaffAttentionQueue } from "./StaffAttentionQueue";
import { StaffOverviewCalendar } from "./StaffOverviewCalendar";
import { StaffOverviewActivity } from "./StaffOverviewActivity";
import { StaffRecentRequests } from "./StaffRecentRequests";
import { StaffOverviewTrends } from "./StaffOverviewTrends";

export function StaffOverview({ data, basePath }: WorkspaceProps) {
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{
    key: number;
    overview?: StaffOverviewData;
    error?: string;
  } | null>(null);
  useEffect(() => {
    if (data.preview) return;
    let active = true;
    api<{ staffOverview: StaffOverviewData }>("/staff/request-summary?analytics=true")
      .then(({ staffOverview }) => {
        if (
          !staffOverview ||
          !Array.isArray(staffOverview.queue) ||
          !Array.isArray(staffOverview.recent) ||
          !Array.isArray(staffOverview.activity) ||
          !Array.isArray(staffOverview.technicians) ||
          !Array.isArray(staffOverview.trend) ||
          !Array.isArray(staffOverview.scheduledVisits) ||
          !Object.values(staffOverview.counts).every(
            (value) => Number.isSafeInteger(value) && value >= 0,
          )
        )
          throw new Error("The staff overview could not be loaded.");
        if (active) setResult({ key: retry, overview: staffOverview });
      })
      .catch((error) => {
        if (active) setResult({ key: retry, error: errorMessage(error) });
      });
    return () => {
      active = false;
    };
  }, [data.preview, retry]);
  const current = result?.key === retry ? result : null;
  const overview = current?.overview;
  return (
    <>
      <h1 className="sr-only">Staff overview</h1>
      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: "New requests",
            value: overview?.counts.newRequests,
            icon: "clipboard",
            note: "Awaiting initial review",
          },
          {
            label: "Unassigned requests",
            value: overview?.counts.unassigned,
            icon: "tool",
            note: "Open requests with no active technician assignment",
          },
          {
            label: "Today's visits",
            value: overview?.counts.todayVisits,
            icon: "calendar",
            note: "Scheduled visits · America/Chicago",
          },
          {
            label: "Reports awaiting review",
            value: overview?.counts.reports,
            icon: "document",
            note: "Submitted inspection and completion reports",
          },
        ].map((stat) => (
          <section key={stat.label} className="rounded-xl border border-line bg-white p-4">
            <div className="flex justify-between gap-3">
              <span className="text-sm text-slate-600">{stat.label}</span>
              <Icon name={stat.icon} className="size-5 text-brand" />
            </div>
            <strong className="mt-3 block text-3xl">{stat.value ?? "—"}</strong>
            <p className="mt-2 text-xs">{stat.note}</p>
          </section>
        ))}
      </div>
      {current?.error && (
        <AuthNotice tone="error" message={current.error} className="mb-4">
          <button
            type="button"
            onClick={() => setRetry((value) => value + 1)}
            className="underline"
          >
            Retry overview
          </button>
        </AuthNotice>
      )}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(320px,1fr)]">
        <div className="grid min-w-0 gap-4">
          {overview ? (
            <StaffAttentionQueue rows={overview.queue} basePath={basePath} />
          ) : (
            <section className="rounded-xl border border-line bg-white p-5">
              <h2 className="text-lg font-bold">Needs attention</h2>
              <p role="status" className="py-6 text-sm">
                {data.preview
                  ? "Live request queues and activity appear here when signed in."
                  : current?.error
                    ? "The queue is unavailable. Retry the overview above."
                    : "Loading staff overview…"}
              </p>
            </section>
          )}
          {overview && <StaffOverviewTrends data={overview} />}
          {overview && <StaffOverviewActivity data={overview} basePath={basePath} />}
        </div>
        <div className="grid min-w-0 gap-4">
          <StaffOverviewCalendar basePath={basePath} preview={data.preview} />
          {overview && <StaffRecentRequests rows={overview.recent} basePath={basePath} />}
        </div>
      </div>
    </>
  );
}
