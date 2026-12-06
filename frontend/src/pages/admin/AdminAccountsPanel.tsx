import { useContext, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { DashboardSessionContext } from "@/components/dashboard/dashboardSessionContext";
import { AuthNotice, type AuthNoticeTone } from "@/components/auth/AuthNotice";
import { EmptyState } from "@/components/dashboard/EmptyState";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { UserAvatar } from "@/components/dashboard/UserAvatar";
import { api, authErrorTone, errorMessage } from "@/services/auth";
import type { AccountsPage } from "@/services/accounts";
import type { StaffResult } from "@/services/staff";
import { roleLabels } from "@/config/dashboard";
import { AccountDetailsDialog } from "./AccountDetailsDialog";

export function AdminAccountsPanel() {
  const context = useContext(DashboardSessionContext);
  const [params, setParams] = useSearchParams();
  const query = params.toString();
  const showInactive =
    params.get("includeInactive") === "true" ||
    ["suspended", "deactivated"].includes(params.get("status") ?? "");
  const version = context?.staffVersion ?? 0;
  const [retry, setRetry] = useState(0);
  const key = `${query}:${version}:${retry}`;
  const [result, setResult] = useState<{ key: string; data?: AccountsPage; error?: string } | null>(
    null,
  );
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState("");
  const [cooldowns, setCooldowns] = useState<Record<string, number>>({});
  const [feedback, setFeedback] = useState<{ tone: AuthNoticeTone; message: string } | null>(null);
  useEffect(() => {
    let active = true;
    api<AccountsPage>(`/admin/accounts${query ? `?${query}` : ""}`)
      .then((data) => {
        if (active) setResult({ key, data });
      })
      .catch((error) => {
        if (active) setResult({ key, error: errorMessage(error) });
      });
    return () => {
      active = false;
    };
  }, [query, key]);
  useEffect(() => {
    if (!Object.values(cooldowns).some((seconds) => seconds > 0)) return;
    const timer = window.setTimeout(
      () =>
        setCooldowns((previous) =>
          Object.fromEntries(
            Object.entries(previous).map(([id, seconds]) => [id, Math.max(0, seconds - 1)]),
          ),
        ),
      1000,
    );
    return () => window.clearTimeout(timer);
  }, [cooldowns]);
  const data = result?.key === key ? result.data : undefined,
    error = result?.key === key ? result.error : undefined;
  function filter(field: string, value: string) {
    const next = new URLSearchParams(params);
    next.delete("page");
    if (value) next.set(field, value);
    else next.delete(field);
    setParams(next);
  }
  async function resend(id: string) {
    if (!context || busy || cooldowns[id]) return;
    setBusy(id);
    setFeedback(null);
    try {
      const response = await api<StaffResult>(`/admin/staff/${id}/resend-onboarding`, {
        body: {},
        csrfToken: context.session.csrfToken,
      });
      setFeedback({
        tone: response.delivery === "accepted" ? "success" : "warning",
        message: response.message,
      });
      setCooldowns((previous) => ({ ...previous, [id]: 60 }));
      context.refreshStaff();
    } catch (error) {
      setFeedback({ tone: authErrorTone(error), message: errorMessage(error) });
    } finally {
      setBusy("");
    }
  }
  return (
    <>
      {feedback && (
        <AuthNotice tone={feedback.tone} message={feedback.message} className="mb-5" autoFocus />
      )}
      <section className="overflow-hidden rounded-xl border border-line bg-white">
        <div className="flex flex-col flex-wrap gap-3 border-b border-line p-5 lg:flex-row">
          <form
            className="flex min-w-0 flex-1 gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              filter(
                "search",
                String(new FormData(event.currentTarget).get("search") ?? "").trim(),
              );
            }}
          >
            <label className="min-w-0 flex-1">
              <span className="sr-only">Search accounts</span>
              <input
                key={params.get("search") ?? ""}
                name="search"
                defaultValue={params.get("search") ?? ""}
                maxLength={100}
                placeholder="Search name or email"
                className="h-11 w-full rounded-lg border border-line px-3 text-sm"
              />
            </label>
            <button className="rounded-lg border border-line px-3 text-sm font-medium">
              Search
            </button>
          </form>
          <label>
            <span className="sr-only">Filter account role</span>
            <select
              value={params.get("role") ?? ""}
              onChange={(event) => filter("role", event.target.value)}
              className="h-11 w-full rounded-lg border border-line bg-white px-3 text-sm"
            >
              <option value="">All roles</option>
              {(["staff", "technician", "customer", "admin"] as const).map((role) => (
                <option key={role} value={role}>
                  {roleLabels[role]}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="sr-only">Filter account status</span>
            <select
              value={params.get("status") ?? (showInactive ? "" : "active")}
              onChange={(event) => {
                const next = new URLSearchParams(params);
                next.delete("page");
                if (event.target.value) next.set("status", event.target.value);
                else next.delete("status");
                if (event.target.value !== "active") next.set("includeInactive", "true");
                setParams(next);
              }}
              className="h-11 w-full rounded-lg border border-line bg-white px-3 text-sm"
            >
              {showInactive && <option value="">All statuses</option>}
              {["active", "suspended", "deactivated"].map((status) => (
                <option key={status}>{status}</option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => setParams({})}
            className="px-3 text-sm text-muted underline"
          >
            Clear filters
          </button>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={showInactive}
              onChange={(event) => {
                const next = new URLSearchParams(params);
                next.delete("page");
                next.delete("status");
                if (event.target.checked) next.set("includeInactive", "true");
                else next.delete("includeInactive");
                setParams(next);
              }}
              className="size-4 accent-brand"
            />
            Show suspended and deactivated accounts
          </label>
        </div>
        {error ? (
          <div className="p-5">
            <AuthNotice tone="error" message={error}>
              <button
                type="button"
                onClick={() => setRetry((value) => value + 1)}
                className="font-medium underline"
              >
                Retry accounts
              </button>
            </AuthNotice>
          </div>
        ) : !data ? (
          <p role="status" className="p-6 text-sm">
            Loading accounts…
          </p>
        ) : data.accounts.length ? (
          <div className="divide-y divide-line">
            {data.accounts.map((account) => (
              <article
                key={account.id}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-5 sm:px-6"
              >
                <button
                  type="button"
                  aria-label={`View ${account.fullName}`}
                  onClick={() => setSelected(account.id)}
                  className="flex min-w-0 flex-1 items-center gap-4 text-left"
                >
                  <UserAvatar name={account.fullName} url={account.avatarUrl} />
                  <span className="min-w-0">
                    <strong className="block text-sm font-medium hover:text-brand">
                      {account.fullName}
                    </strong>
                    <span className="mt-1 block break-words text-xs text-muted">
                      {account.email}
                    </span>
                    <span className="mt-1 block text-xs text-muted">
                      {roleLabels[account.role]}
                      {account.role === "staff" && account.mustChangePassword
                        ? " · Password setup required"
                        : ""}
                    </span>
                  </span>
                </button>
                <div className="flex flex-wrap items-center gap-3">
                  <StatusBadge status={account.accountStatus} />
                  {account.role === "staff" &&
                    account.mustChangePassword &&
                    account.accountStatus === "active" && (
                      <button
                        type="button"
                        disabled={Boolean(busy) || Boolean(cooldowns[account.id])}
                        onClick={() => void resend(account.id)}
                        className="rounded-lg border border-line px-3 py-2 text-sm font-medium disabled:opacity-50"
                      >
                        {busy === account.id
                          ? "Sending…"
                          : cooldowns[account.id]
                            ? `Resend in ${cooldowns[account.id]}s`
                            : "Resend staff credentials"}
                      </button>
                    )}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <EmptyState
            title="No matching accounts"
            description="Try another role, account status, or search."
            icon="users"
          />
        )}
        {data && (
          <div className="flex items-center justify-between border-t border-line px-6 py-4 text-sm">
            <button
              type="button"
              disabled={data.page <= 1}
              onClick={() => {
                const next = new URLSearchParams(params);
                next.set("page", String(data.page - 1));
                setParams(next);
              }}
              className="rounded border border-line px-3 py-2 disabled:opacity-40"
            >
              Previous
            </button>
            <span>Page {data.page}</span>
            <button
              type="button"
              disabled={!data.hasMore}
              onClick={() => {
                const next = new URLSearchParams(params);
                next.set("page", String(data.page + 1));
                setParams(next);
              }}
              className="rounded border border-line px-3 py-2 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        )}
      </section>
      {selected && (
        <AccountDetailsDialog
          key={selected}
          id={selected}
          onClose={() => setSelected(null)}
          onChanged={(message) => {
            setSelected(null);
            setFeedback({ tone: "success", message });
            setRetry((value) => value + 1);
            context?.refreshStaff();
            if (data && data.accounts.length === 1 && data.page > 1) {
              const next = new URLSearchParams(params);
              next.set("page", String(data.page - 1));
              setParams(next);
            }
          }}
        />
      )}
    </>
  );
}
