import { useState } from "react";
import { AdminTrendChart } from "@/pages/admin/AdminTrendChart";
import type { StaffOverviewData } from "./staffOverviewTypes";

export function StaffOverviewTrends({ data }: { data: StaffOverviewData }) {
  const [days, setDays] = useState<7 | 30>(30);
  const trend = data.trend.slice(-days);
  const received = trend.reduce((total, day) => total + day.created, 0);
  const completed = trend.reduce((total, day) => total + day.closed, 0);
  const maximum = Math.max(1, ...data.scheduledVisits.map((day) => day.count));
  const totalVisits = data.scheduledVisits.reduce((total, day) => total + day.count, 0);
  return (
    <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <section className="min-w-0 rounded-xl border border-line bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold">Requests received vs completed</h2>
          <div className="flex gap-1" aria-label="Request trend period">
            {([7, 30] as const).map((period) => (
              <button
                key={period}
                type="button"
                aria-pressed={days === period}
                onClick={() => setDays(period)}
                className={`min-h-11 rounded-lg px-3 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${days === period ? "bg-brand text-white" : "bg-slate-100 text-slate-700"}`}
              >
                {period} days
              </button>
            ))}
          </div>
        </div>
        <p className="mb-3 mt-2 text-xs">
          {received} received · {completed} completed (closed)
        </p>
        <AdminTrendChart trend={trend} timezone="America/Chicago" />
        {received === 0 && completed === 0 && (
          <p className="mt-2 text-xs">No requests received or completed in this period.</p>
        )}
        <p className="mt-2 text-xs text-slate-500">Daily totals · America/Chicago</p>
      </section>
      <section className="min-w-0 rounded-xl border border-line bg-white p-4">
        <h2 className="text-base font-bold">Scheduled visits</h2>
        <p className="mt-2 text-xs">{totalVisits} visits · Today and the next six days</p>
        <ul className="mt-5 grid grid-cols-7 gap-2" aria-label="Daily scheduled visit counts">
          {data.scheduledVisits.map((day, index) => {
            const date = new Date(`${day.date}T12:00:00Z`);
            return (
              <li key={day.date} className="min-w-0 text-center">
                <div className="flex h-32 flex-col justify-end">
                  <span className="mb-1 text-xs font-bold">{day.count}</span>
                  <div
                    className={`mx-auto w-full max-w-8 rounded-t-md ${index === 0 ? "bg-brand" : "bg-blue-900"}`}
                    style={{ height: `${(day.count / maximum) * 90}px` }}
                    aria-hidden="true"
                  />
                </div>
                <div className="border-t border-slate-200 pt-2 text-xs">
                  <span className="block font-semibold">
                    {index === 0
                      ? "Today"
                      : date.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" })}
                  </span>
                  <time dateTime={day.date} className="mt-1 block text-slate-500">
                    {date.toLocaleDateString("en-US", {
                      month: "numeric",
                      day: "numeric",
                      timeZone: "UTC",
                    })}
                  </time>
                </div>
              </li>
            );
          })}
        </ul>
        <p className="mt-4 text-xs text-slate-500">
          {totalVisits === 0
            ? "No scheduled visits in the next seven days."
            : "Scheduled visits on active assignments and open requests."}
        </p>
      </section>
    </div>
  );
}
