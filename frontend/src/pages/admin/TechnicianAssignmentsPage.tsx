import { useState } from "react";
import { Link } from "react-router-dom";
import { DashboardHeader } from "@/components/dashboard/DashboardHeader";
import { EmptyState } from "@/components/dashboard/EmptyState";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import type { WorkspaceProps } from "@/types/dashboard";

export function TechnicianAssignmentsPage({ data, basePath }: WorkspaceProps) {
  const [search, setSearch] = useState("");
  const [technician, setTechnician] = useState("All technicians");
  const assigned = data.requests.filter((record) => record.technician);
  const technicians = [...new Set(assigned.map((record) => record.technician!))];
  const records = assigned.filter(
    (record) =>
      (technician === "All technicians" || technician === record.technician) &&
      `${record.technician} ${record.category} ${record.title} ${record.id} ${record.customer}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  return (
    <>
      <DashboardHeader
        title="Assigned technicians"
        description="View assigned technicians, service categories, and request progress. Staff manage assignments."
      />
      <section className="overflow-hidden rounded-xl border border-line bg-white">
        <div className="flex flex-col gap-3 border-b border-line p-5 sm:flex-row">
          <label className="flex-1">
            <span className="sr-only">Search technician assignments</span>
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search technician, service, or request"
              className="h-11 w-full rounded-lg border border-line px-3 text-sm"
            />
          </label>
          <label>
            <span className="sr-only">Filter assigned technician</span>
            <select
              value={technician}
              onChange={(event) => setTechnician(event.target.value)}
              className="h-11 w-full rounded-lg border border-line bg-white px-3 text-sm"
            >
              <option>All technicians</option>
              {technicians.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
        </div>
        {records.length ? (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs text-muted">
                  <tr>
                    {["Technician", "Service category", "Request", "Customer", "Status"].map(
                      (label) => (
                        <th key={label} scope="col" className="px-5 py-4 font-medium">
                          {label}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {records.map((record) => (
                    <tr key={record.id} className="hover:bg-slate-50">
                      <td className="px-5 py-5 font-medium">{record.technician}</td>
                      <td className="px-5 py-5 text-muted">{record.category}</td>
                      <td className="px-5 py-5">
                        <Link
                          to={`${basePath}/requests/${record.id}`}
                          className="font-medium text-brand hover:underline"
                        >
                          {record.id}
                        </Link>
                        <span className="mt-1 block text-xs text-muted">{record.title}</span>
                      </td>
                      <td className="px-5 py-5 text-muted">{record.customer}</td>
                      <td className="px-5 py-5">
                        <StatusBadge status={record.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="divide-y divide-line md:hidden">
              {records.map((record) => (
                <article key={record.id} className="space-y-3 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-base">{record.technician}</h2>
                    <StatusBadge status={record.status} />
                  </div>
                  <p className="text-sm">
                    {record.category} · {record.customer}
                  </p>
                  <Link
                    to={`${basePath}/requests/${record.id}`}
                    className="block text-sm font-medium text-brand"
                  >
                    {record.id} · {record.title}
                  </Link>
                </article>
              ))}
            </div>
          </>
        ) : (
          <EmptyState
            title={
              data.preview
                ? "No matching assignments"
                : "Assignment information is not available yet"
            }
            description={
              data.preview
                ? "Try a different technician, service category, or request reference."
                : "Assigned technicians and their service requests will appear here when assignment records are available."
            }
            icon="tool"
          />
        )}
      </section>
    </>
  );
}
