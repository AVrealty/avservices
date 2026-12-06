import { useEffect, useState } from "react";
import { api, errorMessage } from "@/services/auth";
import type { Technician } from "@/types/assignments";
import { AuthNotice } from "@/components/auth/AuthNotice";

export function TechnicianPicker({
  value,
  onChange,
  disabled = false,
  required = true,
  eligibleOnly = true,
}: {
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
  required?: boolean;
  eligibleOnly?: boolean;
}) {
  const [search, setSearch] = useState(""),
    [page, setPage] = useState(1),
    [retry, setRetry] = useState(0),
    [selected, setSelected] = useState<Technician | null>(null);
  const key = `${search}:${page}:${retry}`;
  const [result, setResult] = useState<{
    key: string;
    technicians?: Technician[];
    hasMore?: boolean;
    error?: string;
  } | null>(null);
  useEffect(() => {
    let active = true;
    const timeout = window.setTimeout(() => {
      void api<{ technicians: Technician[]; hasMore: boolean }>(
        `/staff/technicians?${new URLSearchParams({ search, page: String(page), eligibleOnly: String(eligibleOnly) })}`,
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
      clearTimeout(timeout);
    };
  }, [key, page, search, eligibleOnly]);
  const current = result?.key === key ? result : null;
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-3">
      <label className="block text-sm font-medium">
        Find technician
        <input
          type="search"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
          placeholder="Search by name"
          className="mt-2 h-11 w-full rounded border border-line bg-white px-3"
        />
      </label>
      {current?.error && (
        <AuthNotice tone="error" message={current.error}>
          <button
            type="button"
            onClick={() => setRetry((value) => value + 1)}
            className="font-semibold underline"
          >
            Retry technicians
          </button>
        </AuthNotice>
      )}
      <label className="block text-sm font-medium">
        Technician
        <select
          required={required}
          value={value}
          onChange={(event) => {
            const id = event.target.value;
            setSelected(current?.technicians?.find((row) => row.id === id) ?? null);
            onChange(id);
          }}
          className="mt-2 h-11 w-full rounded border border-line bg-white px-3"
        >
          <option value="">
            {!current
              ? "Loading technicians…"
              : required
                ? "Choose a technician"
                : "All technicians"}
          </option>
          {value && !current?.technicians?.some((row) => row.id === value) && (
            <option value={value}>{selected?.fullName ?? "Selected technician"}</option>
          )}
          {current?.technicians?.map((row) => (
            <option key={row.id} value={row.id}>
              {row.fullName} · {row.upcomingVisits} upcoming visits
            </option>
          ))}
        </select>
      </label>
      {current?.technicians?.length === 0 && (
        <p className="text-sm text-muted">No eligible technicians found.</p>
      )}
      <div className="flex items-center justify-between text-xs">
        <button
          type="button"
          disabled={page === 1}
          onClick={() => setPage((value) => value - 1)}
          className="underline disabled:opacity-40"
        >
          Previous technicians
        </button>
        <span>Page {page}</span>
        <button
          type="button"
          disabled={!current?.hasMore}
          onClick={() => setPage((value) => value + 1)}
          className="underline disabled:opacity-40"
        >
          More technicians
        </button>
      </div>
    </fieldset>
  );
}
