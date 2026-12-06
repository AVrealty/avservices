import { useState } from "react";
import { money, type WorkEstimate, type ServiceWork } from "@/types/work";
import type { Role } from "@/services/auth";
import type { WorkOperation } from "@/types/work";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { CustomerEstimateStatus } from "@/components/customer/CustomerEstimateStatus";
import { Icon } from "@/components/common/Icon";
import { Link } from "react-router-dom";

export function EstimateCard({
  estimate,
  work,
  role,
  operation,
  allowPartsConfirmation = true,
  standalone = false,
}: {
  estimate: WorkEstimate;
  work: ServiceWork;
  role: Role;
  operation: WorkOperation;
  allowPartsConfirmation?: boolean;
  standalone?: boolean;
}) {
  const [note, setNote] = useState(""),
    [confirmed, setConfirmed] = useState(false),
    [partsConfirmed, setPartsConfirmed] = useState(false);
  const current = work.currentEstimateId === estimate.id;
  const [selectedParts, setSelectedParts] = useState<string[]>([]);
  const pendingParts = estimate.parts.filter((part) => !part.ready);
  return (
    <article
      className={
        standalone
          ? "rounded-2xl border border-line bg-white p-5 shadow-sm sm:p-8"
          : "rounded-lg border border-line p-5"
      }
    >
      {standalone && <h1 className="sr-only">Your service estimate</h1>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {standalone ? (
          <div>
            <p className="mb-2 text-xs font-semibold tracking-wider text-slate-500 uppercase">
              Version {estimate.revision}
            </p>
            <h2 className="text-xl font-bold leading-snug sm:text-2xl">
              {work.services?.map((service) => service.name).join(" & ") || "Home service estimate"}
            </h2>
          </div>
        ) : (
          <h3 className="text-lg">
            Estimate · {role === "customer" ? "Version" : "Revision"} {estimate.revision}
          </h3>
        )}
        {role === "customer" ? (
          <CustomerEstimateStatus status={estimate.status} />
        ) : (
          <StatusBadge status={estimate.status.replaceAll("_", " ")} />
        )}
      </div>
      <div className={standalone ? "mt-6 border-t border-line pt-5" : "mt-4"}>
        {standalone && (
          <h3 className="mb-2 text-xs font-semibold tracking-wider text-slate-500 uppercase">
            Scope of work
          </h3>
        )}
        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-600">
          {estimate.scope}
        </p>
      </div>
      {estimate.items && (
        <div
          className="mt-6 overflow-x-auto"
          tabIndex={0}
          role="region"
          aria-label="Estimate pricing"
        >
          <table
            aria-label="Estimate line items"
            className="w-full min-w-[420px] text-left text-sm"
          >
            <thead className="border-b border-line bg-slate-50 text-xs text-slate-500">
              <tr>
                <th scope="col" className="rounded-tl-lg px-4 py-3">
                  Service / labor
                </th>
                <th scope="col" className="px-3 text-center">
                  Qty
                </th>
                <th scope="col" className="whitespace-nowrap px-3 text-right">
                  Unit price
                </th>
                <th scope="col" className="rounded-tr-lg px-4 text-right">
                  Amount
                </th>
              </tr>
            </thead>
            <tbody>
              {estimate.items.map((item, index) => (
                <tr key={index} className="border-b border-line hover:bg-slate-50/60">
                  <td className="px-4 py-4 font-medium">{item.description}</td>
                  <td className="px-3 text-center tabular-nums text-slate-600">{item.quantity}</td>
                  <td className="whitespace-nowrap px-3 text-right tabular-nums text-slate-600">
                    {money(item.unitCents)}
                  </td>
                  <td className="whitespace-nowrap px-4 text-right font-semibold tabular-nums">
                    {money(item.unitCents * item.quantity)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {estimate.totalCents !== undefined && (
        <div className="mt-4 flex items-center justify-between gap-4 rounded-xl bg-navy px-5 py-4 text-white">
          <span className="text-sm font-medium">Estimate total</span>
          <strong className="text-2xl font-semibold tabular-nums">
            {money(estimate.totalCents)}
          </strong>
        </div>
      )}
      {estimate.parts.length > 0 && (
        <div className="mt-6 rounded-xl border border-line bg-slate-50 p-5">
          <h4 className="flex items-center gap-2 text-sm font-semibold">
            <Icon name="tool" className="size-4" />
            Parts to provide
          </h4>
          <ul className="mt-3 space-y-2 text-sm">
            {estimate.parts.map((part, i) => (
              <li
                key={i}
                className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-line bg-white px-3 py-2.5"
              >
                <span className="min-w-0 flex-1">
                  {part.description} × {part.quantity}
                  {part.requestItemId
                    ? ` · ${work.services?.find((service) => service.id === part.requestItemId)?.name ?? "Service"}`
                    : ""}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${part.ready ? "bg-green-50 text-green-800" : "bg-amber-50 text-amber-800"}`}
                >
                  {part.ready ? "Ready" : "Needed"}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs">
            {pendingParts.length
              ? "Please purchase these parts and confirm when they are ready for the technician."
              : "All required parts are marked ready."}
            {standalone && pendingParts.length > 0 && (
              <Link
                to={`/customer/requests/${work.requestId}`}
                className="mt-2 block font-semibold text-brand"
              >
                Confirm parts on your service request →
              </Link>
            )}
          </p>
        </div>
      )}
      {estimate.notes && (
        <p className="mt-4 whitespace-pre-wrap break-words text-sm">{estimate.notes}</p>
      )}
      {estimate.decisionNote && (
        <p className="mt-4 whitespace-pre-wrap text-sm">
          <strong>Customer response:</strong> {estimate.decisionNote}
        </p>
      )}
      {estimate.decidedAt && (
        <p className="mt-3 text-xs">
          Customer response recorded{" "}
          {new Intl.DateTimeFormat("en-US", {
            dateStyle: "medium",
            timeStyle: "short",
            timeZone: "America/Chicago",
          }).format(new Date(estimate.decidedAt))}{" "}
          (Central Time)
        </p>
      )}
      {role === "staff" &&
        estimate.status === "draft" &&
        !["closed", "repair_in_progress", "completion_review"].includes(work.status) && (
          <button
            disabled={operation.locked}
            className="mt-5 rounded bg-brand px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
            onClick={() => {
              if (window.confirm("Send this estimate to the customer for approval?"))
                void operation.run({
                  action: "estimate_send",
                  id: estimate.id,
                  expectedVersion: estimate.version,
                });
            }}
          >
            Send to customer
          </button>
        )}
      {role === "customer" &&
        current &&
        estimate.status === "sent" &&
        work.status === "awaiting_approval" && (
          <form
            className="mt-6 space-y-4 rounded-xl border border-line bg-slate-50 p-5"
            onSubmit={(event) => {
              event.preventDefault();
              void operation.run({
                action: "estimate_decide",
                id: estimate.id,
                expectedVersion: estimate.version,
                decision: "changes_requested",
                note,
              });
            }}
          >
            <fieldset disabled={operation.locked} className="space-y-4">
              <label className="flex items-start gap-3 text-sm">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(event) => setConfirmed(event.target.checked)}
                  className="mt-1"
                />
                I approve this scope of work and the estimate total of{" "}
                {money(estimate.totalCents ?? 0)}.
              </label>
              <button
                type="button"
                disabled={!confirmed}
                className="rounded bg-brand px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-40"
                onClick={() =>
                  void operation.run({
                    action: "estimate_decide",
                    id: estimate.id,
                    expectedVersion: estimate.version,
                    decision: "accept",
                    note: "",
                  })
                }
              >
                Approve estimate
              </button>
              <label className="block text-sm font-medium">
                Request changes
                <textarea
                  required
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  maxLength={2000}
                  rows={2}
                  className="mt-2 w-full rounded border border-line p-3"
                />
              </label>
              <button className="rounded border border-orange-300 px-4 py-2.5 text-sm font-semibold text-orange-900">
                Send change request
              </button>
            </fieldset>
          </form>
        )}
      {role === "customer" &&
        allowPartsConfirmation &&
        current &&
        estimate.status === "accepted" &&
        work.status !== "closed" &&
        pendingParts.length > 0 && (
          <div className="mt-5 space-y-4 border-t border-line pt-5">
            <label className="flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                disabled={operation.locked}
                checked={partsConfirmed}
                onChange={(event) => {
                  setPartsConfirmed(event.target.checked);
                  setSelectedParts(
                    event.target.checked
                      ? pendingParts.flatMap((part) => (part.id ? [part.id] : []))
                      : [],
                  );
                }}
                className="mt-1"
              />
              All listed parts are ready at the service address.
            </label>
            {pendingParts
              .filter((part) => part.id)
              .map((part) => (
                <label key={part.id} className="flex items-center gap-3 text-sm">
                  <input
                    type="checkbox"
                    disabled={operation.locked}
                    checked={selectedParts.includes(part.id!)}
                    onChange={(event) => {
                      setPartsConfirmed(false);
                      setSelectedParts((previous) =>
                        event.target.checked
                          ? [...previous, part.id!]
                          : previous.filter((id) => id !== part.id),
                      );
                    }}
                  />
                  {part.description} × {part.quantity}
                  {part.requestItemId
                    ? ` · ${work.services?.find((service) => service.id === part.requestItemId)?.name ?? "Service"}`
                    : " · Shared across services"}
                </label>
              ))}
            <button
              disabled={(!partsConfirmed && !selectedParts.length) || operation.locked}
              className="rounded bg-brand px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-40"
              onClick={() =>
                void operation.run({
                  action: "parts_ready",
                  id: estimate.id,
                  expectedVersion: estimate.version,
                  confirmed: true,
                  ...(selectedParts.length ? { partIds: selectedParts } : {}),
                })
              }
            >
              Confirm parts ready
            </button>
          </div>
        )}
    </article>
  );
}
