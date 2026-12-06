import type { ReactNode } from "react";
import { Icon } from "./Icon";

export type TimelineEntry = {
  id: string;
  title: string;
  createdAt: string;
  actor?: ReactNode;
  avatar?: ReactNode;
};

export function ServiceTimeline({ entries }: { entries: TimelineEntry[] }) {
  const ordered = [...entries].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return (
    <ol className="space-y-0">
      {ordered.map((entry, index) => (
        <li key={entry.id} className="relative flex gap-3 pb-6 last:pb-0">
          {index < ordered.length - 1 && (
            <span aria-hidden="true" className="absolute top-11 bottom-1 left-5 w-px bg-line" />
          )}
          <div className="relative z-10 flex size-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-navy">
            {entry.avatar ?? <Icon name={index === 0 ? "check" : "clock"} className="size-4" />}
          </div>
          <div
            className={`min-w-0 flex-1 rounded-lg p-3 ${index === 0 ? "border border-blue-100 bg-blue-50/60" : "bg-slate-50"}`}
          >
            {index === 0 && (
              <span className="mb-1 block text-xs font-medium text-blue-800">Latest update</span>
            )}
            <p className="break-words text-sm font-semibold text-navy">{entry.title}</p>
            {entry.actor && <p className="mt-1 break-words text-xs text-muted">{entry.actor}</p>}
            <time dateTime={entry.createdAt} className="mt-2 block text-xs text-muted">
              {new Intl.DateTimeFormat("en-US", {
                dateStyle: "medium",
                timeStyle: "short",
                timeZone: "America/Chicago",
              }).format(new Date(entry.createdAt))}{" "}
              CT
            </time>
          </div>
        </li>
      ))}
    </ol>
  );
}
