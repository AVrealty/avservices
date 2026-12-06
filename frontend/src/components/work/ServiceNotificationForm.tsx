import { useState } from "react";
import { useWorkOperation } from "./useWorkOperation";
import { WorkFeedback } from "./WorkFeedback";

export function ServiceNotificationForm({
  requestId,
  version,
  cash = false,
  onUpdated,
}: {
  requestId: string;
  version: number;
  cash?: boolean;
  onUpdated: () => void;
}) {
  const [message, setMessage] = useState("");
  const [receivedBy, setReceivedBy] = useState("");
  const operation = useWorkOperation(requestId, version, () => {
    setMessage("");
    setReceivedBy("");
    onUpdated();
  });
  const fieldClass =
    "mt-1 block w-full rounded-lg border border-line bg-white p-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";
  return (
    <details className="rounded-xl border border-line p-4">
      <summary className="cursor-pointer text-sm font-semibold text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
        {cash ? "Report cash handed over" : "Email a service update to the customer"}
      </summary>
      <form
        className="mt-4 space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void operation.run(
            cash
              ? { action: "cash_report", receivedBy, note: message }
              : { action: "service_update", message },
          );
        }}
      >
        <p className="text-sm text-muted">
          {cash
            ? "Use this form after handing over the full amount due. Tell our staff who received it. Staff must verify receipt before payment is confirmed."
            : "Share a parts delay or another important update. This message will be emailed to the customer."}
        </p>
        <fieldset disabled={operation.locked} className="space-y-3 disabled:opacity-60">
          {cash && (
            <label className="block text-sm font-medium">
              Who received the cash?
              <input
                required
                maxLength={150}
                value={receivedBy}
                onChange={(event) => setReceivedBy(event.target.value)}
                className={fieldClass}
              />
            </label>
          )}
          <label className="block text-sm font-medium">
            {cash ? "Note (optional)" : "Message to customer"}
            <textarea
              required={!cash}
              maxLength={2000}
              rows={3}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              className={fieldClass}
            />
          </label>
          <button
            className="min-h-11 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            type="submit"
          >
            {operation.busy
              ? "Saving..."
              : cash
                ? "Notify staff of cash payment"
                : "Send customer update"}
          </button>
        </fieldset>
      </form>
      <WorkFeedback operation={operation} refresh={onUpdated} />
    </details>
  );
}
