import { useEffect, useState } from "react";
import { api, errorMessage } from "@/services/auth";
import type { Technician } from "@/types/assignments";
import { TechnicianDirectoryCard } from "./TechnicianDirectoryCard";
import { AuthNotice } from "@/components/auth/AuthNotice";

export function TechnicianDirectoryPage() {
  const [search, setSearch] = useState(""),
    [page, setPage] = useState(1),
    [retry, setRetry] = useState(0);
  const key = `${search}:${page}:${retry}`;
  const [result, setResult] = useState<{
    key: string;
    technicians?: Technician[];
    hasMore?: boolean;
    error?: string;
  } | null>(null);
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      void api<{ technicians: Technician[]; hasMore: boolean }>(
        `/staff/technicians?${new URLSearchParams({ search, page: String(page), eligibleOnly: "true", includeDetails: "true" })}`,
      )
        .then((data) => {
          if (!Array.isArray(data.technicians))
            throw new Error("The technician directory could not be loaded.");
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
  }, [search, page, key]);
  const current = result?.key === key ? result : null;
  return (
    <>
      <h1 className="sr-only">Verified technicians</h1>
      <section aria-label="Verified technician directory">
        <div className="mb-6 rounded-xl border border-line bg-white p-5 sm:p-6">
          <label className="block text-sm font-medium">
            Search technicians
            <input
              type="search"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Search by name"
              className="mt-2 h-11 w-full rounded border border-line px-3"
            />
          </label>
          <p className="mt-3 text-xs text-muted">
            Verified technicians available for service assignments.
          </p>
        </div>
        {current?.error ? (
          <AuthNotice tone="error" message={current.error} className="mt-5">
            <button
              type="button"
              onClick={() => setRetry((value) => value + 1)}
              className="font-semibold underline"
            >
              Retry technicians
            </button>
          </AuthNotice>
        ) : !current?.technicians ? (
          <p role="status" className="py-6 text-sm">
            Loading technicians…
          </p>
        ) : current.technicians.length ? (
          <div className="grid items-start gap-5 lg:grid-cols-2 2xl:grid-cols-3">
            {current.technicians.map((tech) => (
              <TechnicianDirectoryCard key={tech.id} technician={tech} />
            ))}
          </div>
        ) : (
          <p className="py-8 text-sm text-muted">
            No verified technicians found. Try a different name.
          </p>
        )}
        <div className="mt-6 flex items-center justify-between gap-3 border-t border-line pt-4 text-sm">
          <button
            type="button"
            disabled={page === 1}
            onClick={() => setPage((value) => value - 1)}
            className="min-h-11 underline disabled:opacity-40"
          >
            Previous technicians
          </button>
          <span>Page {page}</span>
          <button
            type="button"
            disabled={!current?.hasMore}
            onClick={() => setPage((value) => value + 1)}
            className="min-h-11 underline disabled:opacity-40"
          >
            More technicians
          </button>
        </div>
      </section>
    </>
  );
}
