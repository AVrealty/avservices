import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, errorMessage } from "@/services/auth";
import type { Assignment } from "@/types/assignments";
import { inspectionDateLabel } from "@/utils/inspectionDate";
import { DashboardHeader } from "@/components/dashboard/DashboardHeader";
import { AuthNotice } from "@/components/auth/AuthNotice";

export function LiveAssignmentsPage() {
  const [search, setSearch] = useState(""),
    [status, setStatus] = useState(""),
    [page, setPage] = useState(1),
    [retry, setRetry] = useState(0);
  const key = `${search}:${status}:${page}:${retry}`;
  const [result, setResult] = useState<{
    key: string;
    assignments?: Assignment[];
    hasMore?: boolean;
    error?: string;
  } | null>(null);
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      void api<{ assignments: Assignment[]; hasMore: boolean }>(
        `/admin/assignments?${new URLSearchParams({ search, page: String(page), ...(status ? { status } : {}) })}`,
      )
        .then((data) => {
          if (!Array.isArray(data.assignments)) throw new Error("Assignments could not be loaded.");
          if (active) setResult({ key, ...data });
        })
        .catch((error) => {
          if (active) setResult({ key, error: errorMessage(error) });
        });
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [search, status, page, key]);
  const current = result?.key === key ? result : null;
  return (
    <>
      <DashboardHeader
        title="Assigned technicians"
        description="View which technician covers each service request and its planned inspection visits."
      />
      <section className="rounded-xl border border-line bg-white p-5 sm:p-7">
        <div className="flex flex-wrap gap-4">
          <label className="min-w-0 flex-1 text-sm font-medium">
            Search assignments
            <input
              type="search"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Technician name, city, or request reference"
              className="mt-2 h-11 w-full rounded border border-line px-3"
            />
          </label>
          <label className="text-sm font-medium">
            Assignment status
            <select
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
              className="mt-2 block h-11 rounded border border-line bg-white px-3"
            >
              <option value="">All</option>
              <option value="active">Active</option>
              <option value="ended">Ended</option>
            </select>
          </label>
        </div>
        {current?.error ? (
          <AuthNotice tone="error" message={current.error} className="mt-5">
            <button
              type="button"
              onClick={() => setRetry((value) => value + 1)}
              className="font-semibold underline"
            >
              Retry assignments
            </button>
          </AuthNotice>
        ) : !current?.assignments ? (
          <p role="status" className="py-6 text-sm">
            Loading assignments…
          </p>
        ) : current.assignments.length ? (
          <div className="mt-5 divide-y divide-line">
            {current.assignments.map((assignment) => (
              <article key={assignment.id} className="py-5">
                <div className="flex flex-wrap justify-between gap-4">
                  <div>
                    <h2 className="text-base">{assignment.technician.fullName}</h2>
                    <Link
                      to={`/admin/requests/${assignment.requestId}`}
                      className="mt-1 inline-flex text-sm font-semibold text-brand underline"
                    >
                      {assignment.reference}
                    </Link>
                    <p className="mt-2 text-sm">{assignment.city}</p>
                  </div>
                  <span className="self-start rounded-full border border-line px-3 py-1 text-xs capitalize">
                    {assignment.status}
                  </span>
                </div>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {assignment.services.map((item, index) => (
                    <li key={`${item.id}:${index}`} className="rounded bg-paper px-2 py-1 text-xs">
                      {item.categoryName}
                      {item.releasedAt ? " · Released" : ""}
                    </li>
                  ))}
                </ul>
                <ul className="mt-4 space-y-2 text-sm">
                  {assignment.appointments.map((visit) => (
                    <li key={visit.id}>
                      {inspectionDateLabel(visit.inspectionDate)} · {visit.status}
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        ) : (
          <p className="py-8 text-sm text-muted">No matching assignments.</p>
        )}
        <div className="flex justify-between border-t border-line pt-5 text-sm">
          <button
            type="button"
            disabled={page === 1}
            onClick={() => setPage((value) => value - 1)}
            className="underline disabled:opacity-40"
          >
            Previous assignments
          </button>
          <span>Page {page}</span>
          <button
            type="button"
            disabled={!current?.hasMore}
            onClick={() => setPage((value) => value + 1)}
            className="underline disabled:opacity-40"
          >
            More assignments
          </button>
        </div>
      </section>
    </>
  );
}
