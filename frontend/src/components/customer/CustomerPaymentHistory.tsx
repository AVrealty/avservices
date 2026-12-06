import { useState } from "react";
import { Link } from "react-router-dom";
import { useCustomerResource } from "./useCustomerResource";
import { Icon } from "@/components/common/Icon";

type Payment = {
  id: string;
  requestId: string;
  reference: string;
  serviceName: string;
  amountCents: number;
  currency: string;
  method: "stripe" | "cash";
  paidAt: string;
};
export function CustomerPaymentHistory() {
  const [page, setPage] = useState(1);
  const resource = useCustomerResource<{ payments: Payment[]; hasNext: boolean; page: number }>(
    `/payments/history?page=${page}`,
  );
  const data = resource.data;
  return (
    <div className="border-t border-line">
      {resource.error ? (
        <div role="alert" className="p-6">
          <p>{resource.error}</p>
          <button className="mt-3 text-sm font-semibold text-brand" onClick={resource.reload}>
            Retry payment history
          </button>
        </div>
      ) : !data ? (
        <p role="status" className="p-6 text-sm">
          Loading payment history…
        </p>
      ) : !data.payments.length ? (
        <div className="p-7 text-sm text-muted">
          No payments yet. Once a payment is confirmed, your invoice will appear here.
        </div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Past payments and paid invoices</caption>
              <thead className="bg-slate-50 text-xs text-muted">
                <tr>
                  <th className="px-6 py-3">Service request</th>
                  <th className="px-4 py-3">Paid</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-6 py-3">
                    <span className="sr-only">Invoice</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.payments.map((payment) => (
                  <tr key={payment.id} className="hover:bg-slate-50/70">
                    <td className="min-w-48 px-6 py-5">
                      <Link
                        to={`/customer/requests/${payment.requestId}`}
                        className="font-semibold hover:text-brand"
                      >
                        {payment.serviceName}
                      </Link>
                      <p className="mt-1 text-xs text-muted">{payment.reference}</p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-5">
                      <time dateTime={payment.paidAt}>
                        {new Intl.DateTimeFormat("en-US", {
                          dateStyle: "medium",
                          timeZone: "America/Chicago",
                        }).format(new Date(payment.paidAt))}
                      </time>
                      <p className="mt-1 text-xs text-muted">
                        {payment.method === "cash" ? "Cash · Staff confirmed" : "Online · Stripe"}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-5 text-right font-semibold tabular-nums">
                      {new Intl.NumberFormat("en-US", {
                        style: "currency",
                        currency: payment.currency,
                      }).format(payment.amountCents / 100)}
                    </td>
                    <td className="px-6 py-5 text-right">
                      <a
                        href={apiUrl(`/payments/${payment.id}/invoice`)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-line px-3 py-2 text-xs font-semibold hover:border-brand hover:text-brand"
                        aria-label={`View invoice for ${payment.reference}`}
                      >
                        View invoice <Icon name="diagonal" className="size-3.5" />
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {(page > 1 || data.hasNext) && (
            <nav
              aria-label="Payment history pages"
              className="flex items-center justify-between border-t border-line px-6 py-4 text-sm"
            >
              <button
                disabled={page === 1}
                onClick={() => setPage((p) => p - 1)}
                className="font-semibold disabled:opacity-40"
              >
                Previous
              </button>
              <span className="text-muted">Page {page}</span>
              <button
                disabled={!data.hasNext}
                onClick={() => setPage((p) => p + 1)}
                className="font-semibold disabled:opacity-40"
              >
                Next
              </button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
import { apiUrl } from "@/config/api";
