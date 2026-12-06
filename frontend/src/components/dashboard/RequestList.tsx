import { useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "@/components/common/Icon";
import type { ServiceRecord } from "@/types/dashboard";
import { EmptyState } from "./EmptyState";
import { StatusBadge } from "./StatusBadge";

export function RequestList({
  records,
  basePath,
  preview,
  compact = false,
  technician = false,
}: {
  records: ServiceRecord[];
  basePath: string;
  preview: boolean;
  compact?: boolean;
  technician?: boolean;
}) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("All statuses");
  const filtered = records.filter(
    (record) =>
      (status === "All statuses" || record.status === status) &&
      `${record.id} ${record.title} ${record.category} ${record.city} ${record.customer}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const visible = compact ? filtered.slice(0, 4) : filtered;
  const recordPath = `${basePath}/${technician ? "jobs" : "requests"}`;
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-5 sm:px-6">
        <h2 className="text-lg">
          {compact
            ? technician
              ? "Your assignments"
              : "Recent requests"
            : technician
              ? "Assigned jobs"
              : "Service requests"}
        </h2>
        {compact ? (
          <Link
            to={recordPath}
            className="inline-flex items-center gap-2 text-sm font-medium text-brand"
          >
            View all
            <Icon name="arrow" className="size-4" />
          </Link>
        ) : (
          <span className="text-xs text-muted">
            {preview ? `${filtered.length} records` : "Service records"}
          </span>
        )}
      </div>
      {!compact && (
        <div className="flex flex-col gap-3 border-b border-line p-5 sm:flex-row sm:px-6">
          <label className="relative flex-1">
            <span className="sr-only">Search requests</span>
            <span className="absolute top-3 left-3 text-slate-400">
              <Icon name="search" className="size-4" />
            </span>
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by reference, service, or city"
              className="h-10 w-full rounded-lg border border-line pr-3 pl-10 text-sm"
            />
          </label>
          <label>
            <span className="sr-only">Filter request status</span>
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              className="h-10 w-full rounded-lg border border-line bg-white px-3 text-sm sm:w-52"
            >
              {[
                "All statuses",
                "Under review",
                "Inspection scheduled",
                "Awaiting approval",
                "Waiting for parts",
                "Repair scheduled",
                "Awaiting verification",
                "Closed",
              ].map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
        </div>
      )}
      {visible.length ? (
        <>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50/80 text-xs text-slate-500">
                <tr>
                  <th scope="col" className="px-6 py-3 font-medium">
                    Request / Service
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Location
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Status
                  </th>
                  <th scope="col" className="px-5 py-3">
                    <span className="sr-only">Details</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {visible.map((record) => (
                  <tr key={record.id} className="hover:bg-slate-50/60">
                    <td className="px-6 py-5">
                      <Link
                        to={`${recordPath}/${record.id}`}
                        className="font-medium hover:text-brand"
                      >
                        {record.title}
                      </Link>
                      <span className="mt-1 block text-xs text-slate-500">
                        {record.id} · {record.category}
                      </span>
                    </td>
                    <td className="px-4 py-5 text-slate-600">{record.city}</td>
                    <td className="px-4 py-5">
                      <StatusBadge status={record.status} />
                    </td>
                    <td className="px-5 py-5">
                      <Link
                        to={`${recordPath}/${record.id}`}
                        aria-label={`View ${record.id}`}
                        className="grid size-9 place-items-center rounded-lg border border-line hover:border-slate-400"
                      >
                        <Icon name="chevron" className="size-4" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="divide-y divide-line md:hidden">
            {visible.map((record) => (
              <Link
                key={record.id}
                to={`${recordPath}/${record.id}`}
                className="block space-y-3 p-5"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-500">{record.id}</span>
                  <Icon name="chevron" className="size-4" />
                </div>
                <strong className="block text-sm font-medium">{record.title}</strong>
                <span className="block text-xs text-muted">
                  {record.category} · {record.city}
                </span>
                <StatusBadge status={record.status} />
              </Link>
            ))}
          </div>
        </>
      ) : (
        <EmptyState
          title={preview ? "No matching requests" : "Your service workspace is taking shape"}
          description={
            preview
              ? "Try a different search or status filter."
              : "Request tracking will be available here when service management opens."
          }
          icon={technician ? "tool" : "clipboard"}
        />
      )}
    </div>
  );
}
