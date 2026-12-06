import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, errorMessage, type AuthUser } from "@/services/auth";
import type { RequestCounts } from "@/types/requests";
import { DashboardHeader } from "./DashboardHeader";
import { AuthNotice } from "@/components/auth/AuthNotice";
import { LiveRequestList } from "./LiveRequestList";
import { LiveRequestDetail } from "./LiveRequestDetail";
import { CustomerRequestsPage } from "@/pages/customer/CustomerRequestsPage";

export function LiveRequests({
  user,
  id,
  overview = false,
}: {
  user: AuthUser;
  id?: string;
  overview?: boolean;
}) {
  if (id) return <LiveRequestDetail key={id} role={user.role} id={id} />;
  if (user.role === "customer") return <CustomerRequestsPage />;
  return (
    <>
      <DashboardHeader
        title={
          overview
            ? `Good to see you, ${user.fullName.split(" ")[0]}.`
            : user.role === "admin"
              ? "Service requests"
              : "Service requests"
        }
        description="Review submitted services and follow their progress."
      />
      {overview && <RequestSummaryCards role={user.role} />}
      <LiveRequestList role={user.role} compact={overview} />
    </>
  );
}
function RequestSummaryCards({ role }: { role: AuthUser["role"] }) {
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{
    key: number;
    counts?: RequestCounts;
    error?: string;
  } | null>(null);
  useEffect(() => {
    let active = true;
    api<RequestCounts>(`/${role}/request-summary`)
      .then((counts) => {
        if (
          ![counts.total, counts.submitted, counts.underReview, counts.highPriority].every(
            (value) => Number.isSafeInteger(value) && value >= 0,
          )
        )
          throw new Error("Request counts could not be loaded.");
        if (active) setResult({ key: retry, counts });
      })
      .catch((error) => {
        if (active) setResult({ key: retry, error: errorMessage(error) });
      });
    return () => {
      active = false;
    };
  }, [role, retry]);
  const current = result?.key === retry ? result : null;
  return (
    <>
      {current?.error && (
        <AuthNotice tone="error" message={current.error} className="mb-5">
          <button
            type="button"
            onClick={() => setRetry((value) => value + 1)}
            className="font-semibold underline"
          >
            Retry request counts
          </button>
        </AuthNotice>
      )}
      <div
        aria-label="Request overview"
        aria-busy={!current}
        className="mb-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {[
          { label: "Total requests", value: current?.counts?.total, query: "" },
          { label: "Submitted", value: current?.counts?.submitted, query: "?status=submitted" },
          {
            label: "Under review",
            value: current?.counts?.underReview,
            query: "?status=under_review",
          },
          { label: "High priority", value: current?.counts?.highPriority, query: "?priority=high" },
        ].map((card) => (
          <Link
            key={card.label}
            to={`/${role}/requests${card.query}`}
            className="rounded-xl border border-line bg-white p-5 hover:border-slate-400"
          >
            <span className="text-sm text-muted">{card.label}</span>
            <strong className="mt-4 block text-3xl">
              {card.value === undefined ? "—" : card.value}
            </strong>
          </Link>
        ))}
      </div>
    </>
  );
}
