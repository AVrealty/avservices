import { Link } from "react-router-dom";
import type { useAdminAnalytics } from "./useAdminAnalytics";

export function AdminOperationsCard({
  resource,
  basePath,
}: {
  resource: ReturnType<typeof useAdminAnalytics>;
  basePath: string;
}) {
  const items = [
    { label: "New requests", value: resource.counts?.submitted, query: "?status=submitted" },
    { label: "Under review", value: resource.counts?.underReview, query: "?status=under_review" },
    { label: "High priority", value: resource.counts?.highPriority, query: "?priority=high" },
  ];
  return (
    <section className="min-w-0 rounded-xl border border-white bg-white/60 p-4">
      <h2 className="text-base font-bold">Operations at a glance</h2>
      <div className="mt-4 grid grid-cols-3 gap-2">
        {items.map((item) => (
          <Link
            key={item.label}
            to={`${basePath}/requests${item.query}`}
            className="rounded-xl border border-white bg-white/60 p-3 hover:bg-white"
          >
            <span className="block text-xs text-slate-600">{item.label}</span>
            <strong className="mt-3 block text-2xl text-brand">{item.value ?? "—"}</strong>
          </Link>
        ))}
      </div>
      <h3 className="mt-5 text-sm font-semibold">Request watch</h3>
      <div className="mt-2 divide-y divide-slate-200/70">
        {items.map((item) => (
          <Link
            key={item.label}
            to={`${basePath}/requests${item.query}`}
            className="flex min-h-11 items-center justify-between gap-3 py-2 text-xs hover:text-brand"
          >
            <span>{item.label}</span>
            <strong>{item.value ?? "—"}</strong>
          </Link>
        ))}
      </div>
      {resource.error && (
        <button
          type="button"
          onClick={resource.retry}
          className="mt-3 text-xs text-brand underline"
        >
          Retry operations
        </button>
      )}
      <Link
        to={`${basePath}/assignments`}
        className="mt-3 inline-flex min-h-11 items-center text-xs font-semibold text-brand hover:underline"
      >
        View assigned technicians
      </Link>
    </section>
  );
}
