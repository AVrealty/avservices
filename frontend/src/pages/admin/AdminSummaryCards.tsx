import { useContext, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { DashboardSessionContext } from "@/components/dashboard/dashboardSessionContext";
import { Icon } from "@/components/common/Icon";
import { AuthNotice } from "@/components/auth/AuthNotice";
import { api, errorMessage } from "@/services/auth";
import type { AccountSummary } from "@/services/accounts";
import type { WorkspaceData } from "@/types/dashboard";

export function AdminSummaryCards({ data, basePath }: { data: WorkspaceData; basePath: string }) {
  const context = useContext(DashboardSessionContext);
  const version = context?.staffVersion ?? 0;
  const enabled = Boolean(context);
  const [retry, setRetry] = useState(0);
  const key = `${version}:${retry}`;
  const [result, setResult] = useState<{
    key: string;
    summary?: AccountSummary;
    error?: string;
  } | null>(null);
  useEffect(() => {
    if (data.preview || !enabled) return;
    let active = true;
    api<AccountSummary>("/admin/overview")
      .then((summary) => {
        if (
          ![summary.staff, summary.total, summary.active, summary.suspended].every(
            (value) => Number.isSafeInteger(value) && value >= 0,
          )
        )
          throw new Error("Account counts could not be read. Please try again.");
        if (active) setResult({ key, summary });
      })
      .catch((error) => {
        if (active) setResult({ key, error: errorMessage(error) });
      });
    return () => {
      active = false;
    };
  }, [key, data.preview, enabled]);
  const summary = data.preview
    ? {
        staff: data.people.filter((p) => p.role === "staff").length,
        total: data.people.length,
        active: data.people.filter((p) => p.status === "active").length,
        suspended: data.people.filter((p) => p.status === "suspended").length,
      }
    : result?.key === key
      ? result.summary
      : undefined;
  const cards = [
    {
      label: "Staff accounts",
      value: summary?.staff,
      icon: "users",
      query: "?role=staff",
      note: "Manage your administrative team",
    },
    {
      label: "User accounts",
      value: summary?.total,
      icon: "user",
      query: "",
      note: "Customers, technicians, staff, and admins",
    },
    {
      label: "Active accounts",
      value: summary?.active,
      icon: "shield",
      query: "?status=active",
      note: "Accounts marked active",
    },
    {
      label: "Suspended accounts",
      value: summary?.suspended,
      icon: "lock",
      query: "?status=suspended",
      note: "Accounts marked suspended",
    },
  ];
  const failure = result?.key === key ? result.error : undefined;
  return (
    <>
      {failure && (
        <AuthNotice tone="error" message={failure} className="mb-5">
          <button
            type="button"
            onClick={() => setRetry((value) => value + 1)}
            className="font-medium underline"
          >
            Retry account counts
          </button>
        </AuthNotice>
      )}
      <div
        aria-label="Account overview"
        aria-busy={!summary && !failure}
        className="mb-4 grid gap-3 min-[420px]:grid-cols-2 xl:grid-cols-4"
      >
        {cards.map((card) => (
          <Link
            key={card.label}
            to={`${basePath}/accounts${card.query}`}
            className="rounded-[20px] border border-white bg-linear-to-br from-white/85 to-white/40 p-4 shadow-[0_13px_32px_rgba(40,66,102,0.06)] backdrop-blur-xl transition-colors hover:bg-white/90"
          >
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm text-muted">{card.label}</span>
              <span className="grid size-9 place-items-center rounded-xl bg-brand/8">
                <Icon name={card.icon} className="size-4 text-brand" />
              </span>
            </div>
            <strong className="mt-2 block text-3xl font-semibold tracking-tight">
              {card.value === undefined ? "—" : new Intl.NumberFormat("en-US").format(card.value)}
            </strong>
            <p className="mt-2 text-xs">{card.note}</p>
          </Link>
        ))}
      </div>
    </>
  );
}
