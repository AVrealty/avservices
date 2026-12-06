import { useContext, useEffect, useState } from "react";
import { useCustomerListPosition } from "@/components/customer/useCustomerListPosition";
import { CustomerRequestFilters } from "@/components/customer/CustomerRequestFilters";
import { DashboardSessionContext } from "./dashboardSessionContext";
import { customerListState } from "@/utils/customerListState";
import { customerStatusLabel, customerActionLabel } from "@/utils/customerLabels";
import { Link, useSearchParams } from "react-router-dom";
import { api, errorMessage, type Role } from "@/services/auth";
import type { SavedRequestSummary } from "@/types/requests";
import { services } from "@/content/site";
import { AuthNotice } from "@/components/auth/AuthNotice";
import { StatusBadge } from "./StatusBadge";
import { requestStatusLabel } from "@/utils/requestLabels";
import { inspectionDateLabel } from "@/utils/inspectionDate";
import { CustomerRequestCard } from "@/components/customer/CustomerRequestCard";
import type { RequestCounts } from "@/types/requests";
import { TechnicianJobCard } from "@/components/technician/TechnicianJobCard";

export function PriorityBadge({ priority }: { priority: string }) {
  return (
    <span
      className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-medium capitalize ${priority === "high" ? "border-orange-200 bg-orange-50 text-orange-900" : "border-slate-200 bg-slate-50 text-slate-700"}`}
    >
      {priority} priority
    </span>
  );
}
export function LiveRequestList({
  role,
  compact = false,
  counts,
}: {
  role: Role;
  compact?: boolean;
  counts?: RequestCounts;
}) {
  const [params, setParams] = useSearchParams();
  const viewer = useContext(DashboardSessionContext)?.session.user.id ?? "";
  const query = compact ? "limit=4" : params.toString();
  const [retry, setRetry] = useState(0);
  const key = `${viewer}:${query}:${retry}:${role}`;
  const [result, setResult] = useState<{
    key: string;
    requests?: SavedRequestSummary[];
    nextCursor?: string | null;
    error?: string;
  } | null>(null);
  const [previous, setPrevious] = useState<string[]>(() =>
    role === "customer"
      ? (customerListState(viewer, `/customer/requests${params.toString() ? `?${params}` : ""}`)
          ?.cursors ?? [])
      : [],
  );
  useEffect(() => {
    let active = true;
    api<{ requests: SavedRequestSummary[]; nextCursor: string | null }>(
      `/${role}/${role === "technician" ? "jobs" : "requests"}${query ? `?${query}` : ""}`,
    )
      .then((response) => {
        if (!Array.isArray(response.requests))
          throw new Error("The request list could not be loaded.");
        if (active) setResult({ key, ...response });
      })
      .catch((error) => {
        if (active) setResult({ key, error: errorMessage(error) });
      });
    return () => {
      active = false;
    };
  }, [key, query, role]);
  const current = result?.key === key ? result : null;
  const returning = useCustomerListPosition(
    role === "customer" && Boolean(current?.requests),
    previous,
  );
  function filter(name: string, value: string) {
    const next = new URLSearchParams(params);
    next.delete("cursor");
    if (name === "q") next.delete("reference");
    if (name === "group") next.delete("status");
    if (value) next.set(name, value);
    else next.delete(name);
    setPrevious([]);
    setParams(next);
  }
  return (
    <section
      aria-label="Service request list"
      className={`overflow-hidden rounded-xl border border-line bg-white ${role === "customer" ? "shadow-[0_4px_16px_#10203308]" : ""}`}
    >
      {role === "customer" && !compact ? (
        <div
          className="mx-5 flex gap-3 overflow-x-auto border-b border-line pt-1 sm:mx-6 sm:gap-6"
          aria-label="Request groups"
        >
          {[
            { label: "All requests", value: "", count: counts?.total },
            {
              label: "Active",
              value: "active",
              count:
                counts?.total !== undefined && counts.completed !== undefined
                  ? counts.total - counts.completed
                  : undefined,
            },
            { label: "Completed", value: "completed", count: counts?.completed },
          ].map((tab) => (
            <button
              key={tab.label}
              type="button"
              aria-pressed={(params.get("group") ?? "") === tab.value}
              aria-label={tab.count === undefined ? tab.label : `${tab.label} ${tab.count}`}
              onClick={() => filter("group", tab.value)}
              className={`flex shrink-0 items-center gap-2 border-b-2 px-2 py-4 text-sm font-semibold ${(params.get("group") ?? "") === tab.value ? "border-brand text-brand" : "border-transparent text-navy hover:text-brand"}`}
            >
              {tab.label}
              {tab.count !== undefined && (
                <span
                  className={`rounded-md px-2 py-0.5 text-xs ${(params.get("group") ?? "") === tab.value ? "bg-red-50" : "bg-slate-100"}`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3 border-b border-line p-5">
          <h2 className="text-lg">
            {compact ? "Recent requests" : role === "technician" ? "Your jobs" : "Service requests"}
          </h2>
          {compact && (
            <Link
              to={`/${role}/${role === "technician" ? "jobs" : "requests"}`}
              className="text-sm font-semibold text-brand"
            >
              View all
            </Link>
          )}
        </div>
      )}
      {!compact && role === "customer" && (
        <CustomerRequestFilters
          params={params}
          filter={filter}
          clear={() => {
            setPrevious([]);
            setParams({});
          }}
        />
      )}
      {!compact && role !== "customer" && (
        <div
          className={
            role === "technician"
              ? "grid grid-cols-1 gap-3 border-b border-line bg-slate-50/60 p-5 sm:grid-cols-2 xl:grid-cols-4 [&_select]:w-full [&>label]:min-w-0 [&>label]:flex [&>label]:flex-col [&>label]:gap-2 [&_input[type=date]]:ml-0 [&>form]:sm:col-span-2"
              : "flex flex-wrap gap-3 border-b border-line p-5"
          }
        >
          <form
            className="flex min-w-0 flex-1 gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              filter(
                "reference",
                String(new FormData(event.currentTarget).get("reference") ?? "").trim(),
              );
            }}
          >
            <label className="min-w-0 flex-1">
              <span className="sr-only">Search request reference</span>
              <input
                key={params.get("reference")}
                name="reference"
                defaultValue={params.get("reference") ?? ""}
                placeholder="Request reference, e.g. AV-000123"
                maxLength={21}
                className="h-11 w-full rounded-lg border border-line px-3 text-sm"
              />
            </label>
            <button className="rounded-lg border border-line px-4 text-sm font-medium">
              Search
            </button>
          </form>
          <label>
            <span className="sr-only">Filter request status</span>
            <select
              value={params.get("status") ?? ""}
              onChange={(event) => filter("status", event.target.value)}
              className="h-11 rounded-lg border border-line bg-white px-3 text-sm"
            >
              <option value="">All statuses</option>
              <option value="submitted">Submitted</option>
              <option value="under_review">Under review</option>
              <option value="assigned">Assigned</option>
              <option value="inspection_scheduled">Visit scheduled</option>
              {[
                "inspection_review",
                "ready_for_estimate",
                "awaiting_approval",
                "estimate_changes_requested",
                "awaiting_parts",
                "ready_for_repair",
                "repair_in_progress",
                "completion_review",
                "awaiting_customer_confirmation",
                "completion_issue_reported",
                "ready_to_close",
                "closed",
              ].map((status) => (
                <option key={status} value={status}>
                  {requestStatusLabel(status)}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="sr-only">Filter priority</span>
            <select
              value={params.get("priority") ?? ""}
              onChange={(event) => filter("priority", event.target.value)}
              className="h-11 rounded-lg border border-line bg-white px-3 text-sm"
            >
              <option value="">All priorities</option>
              <option value="high">High</option>
              <option value="normal">Normal</option>
              <option value="low">Low</option>
            </select>
          </label>
          <label>
            <span className="sr-only">Filter service</span>
            <select
              value={params.get("category") ?? ""}
              onChange={(event) => filter("category", event.target.value)}
              className="h-11 max-w-full rounded-lg border border-line bg-white px-3 text-sm"
            >
              <option value="">All services</option>
              {services.map((service) => (
                <option key={service.id} value={service.id}>
                  {service.name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => {
              setPrevious([]);
              setParams({});
            }}
            className="px-2 text-sm underline"
          >
            Clear filters
          </button>
          <label className="text-xs text-muted">
            From (UTC)
            <input
              type="date"
              value={params.get("from") ?? ""}
              onChange={(event) => filter("from", event.target.value)}
              className="ml-2 h-11 rounded-lg border border-line px-3 text-sm text-navy"
            />
          </label>
          <label className="text-xs text-muted">
            To (UTC)
            <input
              type="date"
              value={params.get("to") ?? ""}
              onChange={(event) => filter("to", event.target.value)}
              className="ml-2 h-11 rounded-lg border border-line px-3 text-sm text-navy"
            />
          </label>
        </div>
      )}
      {current?.error ? (
        <div className="p-5">
          <AuthNotice tone="error" message={current.error}>
            <button
              type="button"
              onClick={() => setRetry((value) => value + 1)}
              className="font-medium underline"
            >
              Retry requests
            </button>
          </AuthNotice>
        </div>
      ) : !current?.requests ? (
        <p role="status" className="p-6 text-sm">
          Loading requests…
        </p>
      ) : current.requests.length ? (
        <div
          className={
            ["customer", "technician"].includes(role) && !compact
              ? "space-y-3 p-4 sm:p-5"
              : "divide-y divide-line"
          }
        >
          {current.requests.map((request) =>
            role === "customer" && !compact ? (
              <CustomerRequestCard
                key={request.id}
                request={request}
                from={returning.from}
                remember={returning.remember}
              />
            ) : role === "technician" && !compact ? (
              <TechnicianJobCard key={request.id} request={request} />
            ) : (
              <Link
                key={request.id}
                to={`/${role}/${role === "technician" ? "jobs" : "requests"}/${request.id}`}
                state={role === "customer" ? { from: returning.from } : undefined}
                onClick={() => {
                  if (role === "customer") returning.remember();
                }}
                className="flex flex-wrap items-start justify-between gap-4 px-5 py-5 hover:bg-slate-50 sm:px-6"
              >
                <div className="min-w-0">
                  <strong className="text-base text-navy">{request.reference}</strong>
                  <p className="mt-1 text-sm">
                    {request.city} · {request.itemCount}{" "}
                    {request.itemCount === 1 ? "service" : "services"}
                  </p>
                  {request.nextVisit && (
                    <p className="mt-2 text-sm">
                      Next visit: {inspectionDateLabel(request.nextVisit.inspectionDate)}
                    </p>
                  )}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {[...new Set(request.services.map((service) => service.categoryName))].map(
                      (name) => (
                        <span key={name} className="rounded border border-line px-2 py-1 text-xs">
                          {name}
                        </span>
                      ),
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge
                    status={
                      role === "customer"
                        ? customerStatusLabel(request.status)
                        : requestStatusLabel(request.status)
                    }
                  />
                  <PriorityBadge priority={request.priority} />
                  {role === "customer" && (
                    <span className="w-full pt-2 text-right text-sm font-semibold text-brand">
                      {customerActionLabel(request.status)} →
                    </span>
                  )}
                </div>
              </Link>
            ),
          )}
        </div>
      ) : (
        <div className="p-8 text-center">
          <h3 className="text-lg">No requests found</h3>
          <p className="mt-2 text-sm">
            {role === "customer"
              ? "Your submitted requests will appear here."
              : "Try another filter or check again later."}
          </p>
          {role === "customer" && (
            <Link to="/request-service" className="mt-4 inline-flex font-semibold text-brand">
              Request a service
            </Link>
          )}
        </div>
      )}
      {!compact &&
        current?.requests &&
        (role !== "customer" || previous.length > 0 || current.nextCursor) && (
          <div className="flex justify-between border-t border-line p-5">
            <button
              type="button"
              disabled={!previous.length}
              onClick={() => {
                const cursor = previous.at(-1)!;
                const next = new URLSearchParams(params);
                if (cursor) next.set("cursor", cursor);
                else next.delete("cursor");
                setPrevious((rows) => rows.slice(0, -1));
                setParams(next);
              }}
              className="rounded border border-line px-4 py-2 text-sm disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={!current.nextCursor}
              onClick={() => {
                if (!current.nextCursor) return;
                setPrevious((rows) => [...rows, params.get("cursor") ?? ""]);
                const next = new URLSearchParams(params);
                next.set("cursor", current.nextCursor);
                setParams(next);
              }}
              className="rounded border border-line px-4 py-2 text-sm disabled:opacity-40"
            >
              Next
            </button>
          </div>
        )}
    </section>
  );
}
