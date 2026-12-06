import { Link } from "react-router-dom";
import { Icon } from "@/components/common/Icon";
import { money } from "@/types/work";
import { CustomerEstimateStatus } from "./CustomerEstimateStatus";

type Row = {
  id: string;
  reference: string;
  revision: number;
  status?: string;
  totalCents?: number;
  services?: string[];
  sentAt?: string | null;
  createdAt?: string;
};
export function CustomerEstimateTable({
  rows,
  from,
  remember,
  page,
  hasMore,
  changePage,
}: {
  rows: Row[];
  from: string;
  remember: () => void;
  page: number;
  hasMore: boolean;
  changePage: (page: number) => void;
}) {
  return (
    <section
      aria-label="Your estimates"
      className="overflow-hidden rounded-2xl border border-line bg-white shadow-sm"
    >
      <h1 className="sr-only">Estimates</h1>
      {rows.length > 0 && (
        <div className="flex items-center justify-center gap-3 border-b border-line px-5 py-4 text-center sm:px-6">
          <Icon name="document" className="size-5 text-brand" />
          <h2 className="text-sm font-semibold text-navy">
            Your service estimates are ready to review.
          </h2>
        </div>
      )}
      {rows.length ? (
        <table aria-label="Service estimates" className="block w-full text-left text-sm sm:table">
          <thead className="hidden border-b border-line bg-slate-50 text-xs font-semibold text-slate-500 sm:table-header-group">
            <tr>
              <th scope="col" className="px-6 py-4">
                Service request
              </th>
              <th scope="col" className="px-4 py-4">
                Status
              </th>
              <th scope="col" className="px-4 py-4 text-right">
                Total
              </th>
              <th scope="col" className="px-6 py-4 text-right">
                <span className="sr-only">View estimate</span>
              </th>
            </tr>
          </thead>
          <tbody className="block divide-y divide-line sm:table-row-group">
            {rows.map((row) => (
              <tr
                key={row.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 p-5 transition-colors hover:bg-slate-50/60 sm:table-row sm:p-0"
              >
                <td className="min-w-0 sm:px-6 sm:py-5">
                  <Link
                    to={`/customer/estimates/${row.id}`}
                    state={{ from }}
                    onClick={remember}
                    className="font-semibold text-navy hover:text-brand"
                  >
                    <span className="mb-1.5 block text-base leading-snug">
                      {row.services?.join(" & ") || "Home service request"}
                    </span>
                    <span className="text-xs font-medium text-slate-500">
                      {row.reference} · Version {row.revision}
                    </span>
                  </Link>
                  {(row.sentAt || row.createdAt) && (
                    <p className="mt-1 text-xs text-slate-500">
                      {row.sentAt ? "Sent" : "Created"}{" "}
                      {new Intl.DateTimeFormat("en-US", {
                        dateStyle: "medium",
                        timeZone: "America/Chicago",
                      }).format(new Date((row.sentAt || row.createdAt)!))}
                    </p>
                  )}
                </td>
                <td className="max-w-40 justify-self-end sm:max-w-none sm:px-4 sm:py-5">
                  {row.status && <CustomerEstimateStatus status={row.status} />}
                </td>
                <td className="sm:px-4 sm:py-5 sm:text-right">
                  <span className="mr-2 text-xs text-slate-500 sm:hidden">Total</span>
                  <strong className="text-base font-semibold tabular-nums text-navy">
                    {row.totalCents !== undefined ? money(row.totalCents) : "—"}
                  </strong>
                </td>
                <td className="justify-self-end sm:px-6 sm:py-5 sm:text-right">
                  <Link
                    to={`/customer/estimates/${row.id}`}
                    state={{ from }}
                    onClick={remember}
                    aria-label={row.status === "sent" ? "Review estimate" : "View estimate"}
                    className={`inline-flex items-center gap-2 whitespace-nowrap rounded-lg border px-3 py-2.5 text-xs font-semibold transition-colors ${row.status === "sent" ? "border-brand bg-brand text-white hover:bg-brand-dark" : "border-line bg-white text-navy hover:border-slate-400"}`}
                  >
                    {row.status === "sent" ? "Review estimate" : "View estimate"}
                    <Icon name="arrow" className="size-3.5" />
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="px-6 py-14 text-center">
          <span className="mx-auto mb-4 flex size-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
            <Icon name="document" />
          </span>
          <h2 className="text-lg font-semibold">No estimates yet</h2>
          <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-slate-500">
            Your estimates will appear here when our team has priced your requested services.
          </p>
          <Link
            to="/customer/requests"
            className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-brand"
          >
            View my requests <Icon name="arrow" className="size-4" />
          </Link>
        </div>
      )}
      {(page > 1 || hasMore) && (
        <nav
          aria-label="Estimate pages"
          className="flex items-center justify-between border-t border-line px-5 py-4 text-sm"
        >
          <button
            type="button"
            disabled={page === 1}
            onClick={() => changePage(page - 1)}
            className="rounded-lg border border-line px-3 py-2 font-medium disabled:opacity-40"
          >
            Previous
          </button>
          <span className="text-xs text-slate-500">Page {page}</span>
          <button
            type="button"
            disabled={!hasMore}
            onClick={() => changePage(page + 1)}
            className="rounded-lg border border-line px-3 py-2 font-medium disabled:opacity-40"
          >
            Next
          </button>
        </nav>
      )}
    </section>
  );
}
