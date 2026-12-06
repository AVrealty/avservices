import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useCustomerListPosition } from "@/components/customer/useCustomerListPosition";
import { api, errorMessage, type Role } from "@/services/auth";
import { DashboardHeader } from "@/components/dashboard/DashboardHeader";
import { AuthNotice } from "@/components/auth/AuthNotice";
import { money } from "@/types/work";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { CustomerEstimateTable } from "@/components/customer/CustomerEstimateTable";

type Entry = {
  id: string;
  requestId: string;
  reference: string;
  revision: number;
  status?: string;
  totalCents?: number;
  authorName?: string;
  customerName?: string;
  actualDate?: string;
  services?: string[];
  sentAt?: string | null;
  createdAt?: string;
};
export function WorkDirectory({
  role,
  kind,
}: {
  role: Role;
  kind: "estimates" | "inspection" | "completion";
}) {
  const [params, setParams] = useSearchParams();
  const [localPage, setPage] = useState(1),
    [retry, setRetry] = useState(0),
    [result, setResult] = useState<{
      key: string;
      rows?: Entry[];
      hasMore?: boolean;
      error?: string;
    } | null>(null);
  const selectedPage = Number(params.get("page") ?? 1);
  const page =
    role === "customer"
      ? Number.isSafeInteger(selectedPage) && selectedPage > 0 && selectedPage <= 1000
        ? selectedPage
        : 1
      : localPage;
  const key = `${page}:${retry}:${kind}:${role}`;
  useEffect(() => {
    let active = true;
    api<{ estimates?: Entry[]; reports?: Entry[]; hasMore: boolean }>(
      `/service-work/${kind === "estimates" ? `estimates?page=${page}` : `reviews?kind=${kind}&page=${page}`}`,
    )
      .then((data) => {
        const rows = kind === "estimates" ? data.estimates : data.reports;
        if (!Array.isArray(rows)) throw new Error("This list could not be loaded.");
        if (active) setResult({ key, rows, hasMore: data.hasMore });
      })
      .catch((cause) => {
        if (active) setResult({ key, error: errorMessage(cause) });
      });
    return () => {
      active = false;
    };
  }, [key, page, kind]);
  const current = result?.key === key ? result : null;
  const returning = useCustomerListPosition(Boolean(current?.rows));
  function changePage(next: number) {
    setPage(next);
    if (role === "customer") setParams({ page: String(next) });
  }
  return (
    <>
      {role === "customer" && kind === "estimates" ? null : (
        <DashboardHeader
          title={
            kind === "estimates"
              ? "Estimates"
              : kind === "inspection"
                ? "Inspection reviews"
                : "Completion reviews"
          }
          description={
            kind === "estimates"
              ? role === "customer"
                ? "Review pricing and approve estimates for your services."
                : "View estimates and customer responses for your service requests."
              : "Review technician reports and follow up on work that needs attention."
          }
        />
      )}
      {current?.error && (
        <AuthNotice tone="error" message={current.error} className="mb-5">
          <button onClick={() => setRetry((value) => value + 1)} className="underline">
            Retry
          </button>
        </AuthNotice>
      )}
      {!current && <p role="status">Loading…</p>}
      {current?.rows &&
        (role === "customer" && kind === "estimates" ? (
          <CustomerEstimateTable
            rows={current.rows}
            from={returning.from}
            remember={returning.remember}
            page={page}
            hasMore={Boolean(current.hasMore)}
            changePage={changePage}
          />
        ) : (
          <section className="rounded-xl border border-line bg-white p-5 sm:p-7">
            <ul className="divide-y divide-line">
              {current.rows.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-4 py-5">
                  <div>
                    <Link
                      to={
                        role === "customer"
                          ? `/customer/estimates/${row.id}`
                          : `/${role}/requests/${row.requestId}`
                      }
                      state={role === "customer" ? { from: returning.from } : undefined}
                      onClick={() => {
                        if (role === "customer") returning.remember();
                      }}
                      className="text-base font-semibold text-brand underline"
                    >
                      {row.reference}
                    </Link>
                    {role === "staff" && kind === "estimates" && row.customerName && (
                      <p className="mt-1 max-w-sm break-words text-sm font-medium text-navy">
                        {row.customerName}
                      </p>
                    )}
                    <p className="mt-1 text-xs">
                      {role === "customer" ? "Version" : "Revision"} {row.revision}
                      {row.authorName ? ` · ${row.authorName} · ${row.actualDate}` : ""}
                    </p>
                  </div>
                  {row.status && (
                    <StatusBadge
                      status={
                        role === "customer"
                          ? ((
                              {
                                accepted: "Approved",
                                sent: "Awaiting your approval",
                                changes_requested: "Changes requested",
                                superseded: "Replaced by a newer estimate",
                              } as Record<string, string>
                            )[row.status] ?? row.status.replaceAll("_", " "))
                          : row.status.replaceAll("_", " ")
                      }
                    />
                  )}
                  {row.totalCents !== undefined && (
                    <strong className="text-sm text-navy">{money(row.totalCents)}</strong>
                  )}
                  <Link
                    to={
                      role === "customer"
                        ? `/customer/estimates/${row.id}`
                        : `/${role}/requests/${row.requestId}`
                    }
                    state={role === "customer" ? { from: returning.from } : undefined}
                    onClick={() => {
                      if (role === "customer") returning.remember();
                    }}
                    className="rounded border border-line px-4 py-2.5 text-sm font-semibold"
                  >
                    {kind === "estimates" ? "View estimate" : "Review report"}
                  </Link>
                </li>
              ))}
            </ul>
            {!current.rows.length && (
              <p className="py-8 text-center text-sm">
                {kind === "estimates" ? "No estimates yet." : "No reports awaiting review."}
              </p>
            )}
            <div className="mt-5 flex justify-between">
              <button
                disabled={page === 1}
                className="text-sm underline disabled:opacity-40"
                onClick={() => changePage(page - 1)}
              >
                Previous
              </button>
              <button
                disabled={!current.hasMore}
                className="text-sm underline disabled:opacity-40"
                onClick={() => changePage(page + 1)}
              >
                Next
              </button>
            </div>
          </section>
        ))}
    </>
  );
}
