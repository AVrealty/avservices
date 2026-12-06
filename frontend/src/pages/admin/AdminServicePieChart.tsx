import type { RequestAnalytics } from "@/types/requests";

const colors = ["#173b78", "#c92636", "#598ac4", "#9dbce8", "#76849c", "#694f91"];

export function AdminServicePieChart({ services }: { services: RequestAnalytics["services"] }) {
  const total = services.reduce((sum, service) => sum + service.count, 0);
  const slices = services.map((service, index) => {
    const preceding = services.slice(0, index).reduce((sum, item) => sum + item.count, 0);
    const start = total ? (preceding / total) * 100 : 0;
    const end = total ? ((preceding + service.count) / total) * 100 : 0;
    return { ...service, start, end, color: colors[index % colors.length] };
  });
  if (!total) return <p className="py-6 text-sm">No service requests in this period.</p>;
  return (
    <div>
      <div className="flex flex-wrap items-center justify-center gap-5">
        <div
          role="img"
          aria-label="Service popularity pie chart. Counts and percentages are listed alongside."
          className="size-36 shrink-0 rounded-full border-4 border-white shadow-sm"
          style={{
            background: `conic-gradient(${slices.map((slice) => `${slice.color} ${slice.start}% ${slice.end}%`).join(", ")})`,
          }}
        />
        <ul className="max-h-44 min-w-48 flex-1 space-y-3 overflow-x-hidden overflow-y-auto pr-3 [scrollbar-gutter:stable]">
          {slices.map((slice) => (
            <li
              key={slice.id}
              className="grid grid-cols-[10px_minmax(0,1fr)_auto_auto] items-center gap-2 text-xs"
            >
              <span
                className="size-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: slice.color }}
              />
              <span className="min-w-0 break-words">{slice.name}</span>
              <strong className="whitespace-nowrap tabular-nums">
                {((slice.count / total) * 100).toFixed(1)}%
              </strong>
              <span className="whitespace-nowrap text-slate-500 tabular-nums">({slice.count})</span>
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-4 text-xs">
        Share of service selections. A request can include multiple services.
      </p>
    </div>
  );
}
