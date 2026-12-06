import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, errorMessage } from "@/services/auth";
import { requestStatusLabel } from "@/utils/requestLabels";
import type { SavedRequestSummary } from "@/types/requests";
import type { WorkspaceData } from "@/types/dashboard";

export function AdminRecentRequests({ data, basePath }: { data: WorkspaceData; basePath: string }) {
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{
    key: number;
    requests?: SavedRequestSummary[];
    error?: string;
  } | null>(null);
  useEffect(() => {
    if (data.preview) return;
    let active = true;
    api<{ requests: SavedRequestSummary[] }>("/admin/requests?limit=5")
      .then((response) => {
        if (!Array.isArray(response.requests))
          throw new Error("Recent requests could not be loaded.");
        if (active) setResult({ key: retry, requests: response.requests });
      })
      .catch((error) => {
        if (active) setResult({ key: retry, error: errorMessage(error) });
      });
    return () => {
      active = false;
    };
  }, [data.preview, retry]);
  const current = result?.key === retry ? result : null;
  const rows = data.preview
    ? data.requests
        .slice(0, 5)
        .map((request) => ({
          id: request.id,
          reference: request.id,
          service: request.category,
          city: request.city,
          status: request.status,
        }))
    : current?.requests?.map((request) => ({
        id: request.id,
        reference: request.reference,
        service: request.services.map((service) => service.categoryName).join(", "),
        city: request.city,
        status: requestStatusLabel(request.status),
      }));
  return (
    <section className="min-w-0 rounded-xl border border-white bg-white/60 p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-base font-bold">Recent service requests</h2>
        <Link
          to={`${basePath}/requests`}
          className="inline-flex min-h-11 shrink-0 items-center text-xs font-semibold text-brand hover:underline"
        >
          View all
        </Link>
      </div>
      {current?.error ? (
        <div className="text-sm">
          <p>{current.error}</p>
          <button
            type="button"
            onClick={() => setRetry((value) => value + 1)}
            className="mt-2 text-brand underline"
          >
            Retry requests
          </button>
        </div>
      ) : !rows ? (
        <p role="status" className="py-6 text-sm">
          Loading requests…
        </p>
      ) : rows.length === 0 ? (
        <p className="py-6 text-sm">No service requests yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-blue-950/5 text-slate-600">
              <tr>
                <th className="p-2 font-medium">Request</th>
                <th className="p-2 font-medium">Service</th>
                <th className="p-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70">
              {rows.map((row) => (
                <tr key={row.id}>
                  <td className="px-2 py-3">
                    <Link
                      to={`${basePath}/requests/${row.id}`}
                      className="font-semibold hover:text-brand hover:underline"
                    >
                      {row.reference}
                    </Link>
                    <span className="mt-1 block text-[11px] text-slate-500">{row.city}</span>
                  </td>
                  <td className="max-w-40 px-2 py-3">{row.service}</td>
                  <td className="px-2 py-3">
                    <span className="inline-block rounded-lg bg-blue-50 px-2 py-1 text-[11px] text-blue-900">
                      {row.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
