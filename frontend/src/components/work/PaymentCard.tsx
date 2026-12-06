import { useContext, useEffect, useRef, useState } from "react";
import { api, ApiError, errorMessage } from "@/services/auth";
import { DashboardSessionContext } from "@/components/dashboard/dashboardSessionContext";
import { money } from "@/types/work";
import { AuthNotice } from "@/components/auth/AuthNotice";
import { ServiceNotificationForm } from "./ServiceNotificationForm";

type PaymentDetail = {
  viewerId: string;
  requestId: string;
  version: number;
  canPay: boolean;
  onlineEnabled: boolean;
  requestStatus?: string;
  amountCents: number | null;
  payment: {
    id: string;
    status: "pending" | "paid";
    method: "stripe" | "cash";
    amountCents: number;
    paidAt: string | null;
  } | null;
};

export function PaymentCard({
  requestId,
  version,
  staff = false,
  onUpdated,
}: {
  requestId: string;
  version: number;
  staff?: boolean;
  onUpdated: () => void;
}) {
  const session = useContext(DashboardSessionContext)?.session;
  const [loaded, setDetail] = useState<PaymentDetail | null>(null),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [retry, setRetry] = useState(0),
    [receivedBy, setReceivedBy] = useState(""),
    [amount, setAmount] = useState(""),
    [note, setNote] = useState("");
  const running = useRef(false);
  const [pendingCash, setPendingCash] = useState<Record<string, unknown> | null>(null);
  const detail =
    loaded?.viewerId === session?.user.id && loaded?.requestId === requestId ? loaded : null;
  const polls = useRef(0);
  const refresh = () => setRetry((value) => value + 1);
  useEffect(() => {
    let active = true;
    api<PaymentDetail>(`/payments/requests/${requestId}/payment`)
      .then((data) => {
        if (data.viewerId !== session?.user.id || data.requestId !== requestId)
          throw new Error("Reload this page to check your account.");
        if (active) {
          setDetail(data);
          setError("");
        }
      })
      .catch((cause) => {
        if (active) setError(errorMessage(cause));
      });
    return () => {
      active = false;
    };
  }, [requestId, version, retry, session?.user.id]);
  // Returning from Checkout only refreshes server state; the URL never confirms payment.
  useEffect(() => {
    if (
      staff ||
      new URLSearchParams(window.location.search).get("payment") !== "returned" ||
      detail?.payment?.status === "paid" ||
      polls.current >= 10
    )
      return;
    const timer = window.setTimeout(() => {
      polls.current++;
      refresh();
      onUpdated();
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [staff, detail, retry, onUpdated]);
  async function act(kind: "checkout" | "cash") {
    if (!session || !detail || running.current) return;
    const body =
      kind === "cash"
        ? (pendingCash ?? {
            operationKey: crypto.randomUUID(),
            expectedRequestVersion: detail.version,
            amountCents: Math.round(Number(amount) * 100),
            receivedBy,
            note,
          })
        : { expectedRequestVersion: detail.version };
    if (kind === "cash") setPendingCash(body);
    running.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await api<{
        url?: string;
        paid?: boolean;
        expired?: boolean;
        online?: boolean;
      }>(`/payments/requests/${requestId}/payment/${kind}`, { body, csrfToken: session.csrfToken });
      if (result.url) {
        const url = new URL(result.url);
        if (url.protocol !== "https:" || url.hostname !== "checkout.stripe.com")
          throw new Error("The payment link could not be verified.");
        window.location.assign(url.href);
      } else {
        setPendingCash(null);
        setMessage(
          result.expired
            ? "The earlier checkout expired. Select Pay online to start again."
            : result.online
              ? "An online payment was already received. No cash payment was recorded."
              : "Payment confirmed.",
        );
        refresh();
        onUpdated();
      }
    } catch (cause) {
      setError(errorMessage(cause));
      if (cause instanceof ApiError && cause.status >= 400 && cause.status < 500)
        setPendingCash(null);
      // Preserve the exact cash confirmation for uncertain retries.
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return (
    <section
      aria-label="Service payment"
      className="space-y-4 rounded-xl border border-line bg-white p-6"
    >
      <h2 className="text-xl">Service payment</h2>
      {error && <AuthNotice tone="error" message={error} />}
      {message && <AuthNotice tone="success" message={message} />}
      {!detail && !error && <p role="status">Loading payment details…</p>}
      {detail?.payment?.status === "paid" ? (
        <div className="space-y-4">
          <p className="text-sm font-medium text-green-800">
            Payment confirmed · {money(detail.payment.amountCents)} ·{" "}
            {detail.payment.method === "cash" ? "Cash confirmed by staff" : "Paid online"}
          </p>
          {!staff && detail.payment.id && (
            <div className="flex flex-wrap items-center gap-3">
              <a
                href={apiUrl(`/payments/${detail.payment.id}/invoice?download=1`)}
                download
                className="inline-flex min-h-11 items-center justify-center rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              >
                Download invoice
              </a>
              <a
                href={apiUrl(`/payments/${detail.payment.id}/invoice`)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="View invoice (opens in a new tab)"
                className="inline-flex min-h-11 items-center justify-center rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white underline underline-offset-4 transition-colors hover:bg-brand-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              >
                View invoice
              </a>
            </div>
          )}
        </div>
      ) : (
        detail && (
          <>
            <p className="text-sm text-muted">
              {detail.canPay
                ? `Amount due: ${money(detail.amountCents ?? 0)}. Payment confirmation closes your request automatically.`
                : detail.requestStatus === "closed"
                  ? "No payment receipt is recorded for this historical request."
                  : "Payment becomes available after all completed services have been reviewed and confirmed by the customer."}
            </p>
            {!staff && (
              <p className="text-sm text-muted">
                You or a family member at the property can pay the technician in cash. Our staff
                must confirm receipt before the request closes. Avoid paying online if cash has
                already been handed over.
              </p>
            )}
            {detail.canPay && !staff && (
              <button
                disabled={busy || !detail.onlineEnabled}
                className="rounded bg-brand px-5 py-3 text-sm font-semibold text-white disabled:opacity-40"
                onClick={() => void act("checkout")}
              >
                {busy ? "Opening payment…" : "Pay online with Stripe"}
              </button>
            )}
            {detail.canPay && !staff && !detail.onlineEnabled && (
              <p className="text-sm text-muted">
                Online payment is currently unavailable. Contact our team to arrange cash payment.
              </p>
            )}
            {detail.canPay && staff && (
              <form
                className="space-y-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (
                    window.confirm(
                      `Confirm that ${money(detail.amountCents ?? 0)} was received in cash? This closes the request.`,
                    )
                  )
                    void act("cash");
                }}
              >
                <fieldset
                  disabled={busy || !!pendingCash}
                  className="space-y-3 disabled:opacity-60"
                >
                  <label className="block text-sm font-medium">
                    Cash received by (technician or staff name)
                    <input
                      required
                      maxLength={150}
                      value={receivedBy}
                      onChange={(event) => setReceivedBy(event.target.value)}
                      className="mt-1 block w-full rounded border border-line p-3"
                    />
                  </label>
                  <label className="block text-sm font-medium">
                    Amount received (USD)
                    <input
                      required
                      type="number"
                      min="0"
                      step="0.01"
                      value={amount}
                      onChange={(event) => setAmount(event.target.value)}
                      className="mt-1 block w-full rounded border border-line p-3"
                    />
                  </label>
                  <label className="block text-sm font-medium">
                    Receipt note (optional)
                    <textarea
                      maxLength={2000}
                      value={note}
                      onChange={(event) => setNote(event.target.value)}
                      className="mt-1 block w-full rounded border border-line p-3"
                    />
                  </label>
                </fieldset>
                <button
                  disabled={busy}
                  className="rounded bg-brand px-5 py-3 text-sm font-semibold text-white disabled:opacity-40"
                >
                  {busy
                    ? "Confirming…"
                    : pendingCash
                      ? "Retry cash confirmation"
                      : "Confirm cash received and close"}
                </button>
              </form>
            )}
            {detail.canPay && !staff && (
              <ServiceNotificationForm
                requestId={requestId}
                version={detail.version}
                cash
                onUpdated={() => {
                  refresh();
                  onUpdated();
                }}
              />
            )}
          </>
        )
      )}
      <button
        type="button"
        disabled={busy}
        className="text-sm font-semibold text-brand underline"
        onClick={() => {
          refresh();
          onUpdated();
        }}
      >
        Refresh payment status
      </button>
    </section>
  );
}
import { apiUrl } from "@/config/api";
