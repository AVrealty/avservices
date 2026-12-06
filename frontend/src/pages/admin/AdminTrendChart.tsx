import type { RequestAnalytics } from "@/types/requests";

export function AdminTrendChart({
  trend,
  timezone = "UTC",
}: {
  trend: RequestAnalytics["trend"];
  timezone?: string;
}) {
  const maximum = Math.max(4, ...trend.flatMap((day) => [day.created, day.closed]));
  const ceiling = Math.ceil(maximum / 4) * 4;
  const x = (index: number) => 44 + (index / Math.max(1, trend.length - 1)) * 576;
  const y = (value: number) => 180 - (value / ceiling) * 140;
  const points = (field: "created" | "closed") =>
    trend.map((day, index) => `${x(index)},${y(day[field])}`).join(" ");
  return (
    <div>
      <div className="mb-2 flex flex-wrap gap-4 text-xs text-slate-600">
        <span className="flex items-center gap-2">
          <span className="size-2 rounded-full bg-brand" />
          New requests
        </span>
        <span className="flex items-center gap-2">
          <span className="size-2 rounded-full bg-blue-900" />
          Closed requests
        </span>
      </div>
      <svg
        viewBox="0 0 640 220"
        className="h-44 w-full sm:h-48"
        role="img"
        aria-label={`Daily new and closed service requests over the last ${trend.length} days. Exact values are available below.`}
      >
        <defs>
          <linearGradient id="admin-trend-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#c92636" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#c92636" stopOpacity="0.01" />
          </linearGradient>
        </defs>
        {[0, 1, 2, 3, 4].map((step) => (
          <g key={step}>
            <line
              x1="44"
              x2="620"
              y1={y((ceiling * step) / 4)}
              y2={y((ceiling * step) / 4)}
              stroke="#dce3ef"
            />
            <text
              x="34"
              y={y((ceiling * step) / 4) + 4}
              textAnchor="end"
              fontSize="11"
              fill="#596474"
            >
              {(ceiling * step) / 4}
            </text>
          </g>
        ))}
        {trend.length > 0 && (
          <polygon points={`44,180 ${points("created")} 620,180`} fill="url(#admin-trend-fill)" />
        )}
        <polyline
          points={points("created")}
          fill="none"
          stroke="#c92636"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <polyline
          points={points("closed")}
          fill="none"
          stroke="#173b78"
          strokeWidth="2.5"
          strokeDasharray="6 3"
          strokeLinejoin="round"
        />
        {trend.map((day, index) => (
          <g key={day.date}>
            <circle cx={x(index)} cy={y(day.created)} r="3" fill="#c92636">
              <title>
                {day.date}: {day.created} new, {day.closed} closed
              </title>
            </circle>
            {((index % (trend.length <= 7 ? 2 : 7) === 0 &&
              index < trend.length - (trend.length <= 7 ? 1 : 3)) ||
              index === trend.length - 1) && (
              <text x={x(index)} y="205" textAnchor="middle" fontSize="11" fill="#596474">
                {new Date(`${day.date}T00:00:00Z`).toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                  timeZone: "UTC",
                })}
              </text>
            )}
          </g>
        ))}
      </svg>
      <details className="mt-2 text-xs text-slate-600">
        <summary className="w-fit cursor-pointer rounded py-2 hover:text-brand">
          View daily values
        </summary>
        <div className="mt-2 max-h-48 overflow-auto">
          <table className="w-full text-left">
            <caption className="sr-only">Daily requests in {timezone}</caption>
            <thead>
              <tr>
                <th className="py-2">Date</th>
                <th>New</th>
                <th>Closed</th>
              </tr>
            </thead>
            <tbody>
              {trend.map((day) => (
                <tr key={day.date} className="border-t border-slate-200">
                  <td className="py-2">{day.date}</td>
                  <td>{day.created}</td>
                  <td>{day.closed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
