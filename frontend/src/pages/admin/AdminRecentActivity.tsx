import { Link } from "react-router-dom";
import { UserAvatar } from "@/components/dashboard/UserAvatar";
import type { useAdminAnalytics } from "./useAdminAnalytics";

const activityLabels: Record<string, string> = {
  submitted: "Submitted a service request",
  review_started: "Started a request review",
  assignment_created: "Assigned a technician",
  assignment_reassigned: "Reassigned a technician",
  appointment_scheduled: "Scheduled a visit",
  appointment_rescheduled: "Rescheduled a visit",
  inspection_submitted: "Submitted an inspection",
  completion_submitted: "Submitted completed work",
  estimate_sent: "Sent an estimate",
  estimate_approved: "Approved an estimate",
  repair_started: "Started service work",
  customer_completion_confirmed: "Confirmed completed work",
  customer_completion_issue_reported: "Reported a completion issue",
};

export function AdminRecentActivity({
  resource,
  basePath,
}: {
  resource: ReturnType<typeof useAdminAnalytics>;
  basePath: string;
}) {
  const { analytics, error, preview, retry } = resource;
  return (
    <section className="min-w-0 rounded-xl border border-white bg-white/60 p-5">
      <h2 className="text-base font-bold">Recent user activity</h2>
      <p className="mt-1 text-xs">Latest recorded service actions</p>
      {error ? (
        <div className="mt-4 text-sm">
          <p>{error}</p>
          <button type="button" onClick={retry} className="mt-2 text-brand underline">
            Retry activity
          </button>
        </div>
      ) : !analytics ? (
        <p role="status" className="py-6 text-sm">
          {preview ? "User activity appears here when signed in." : "Loading activity…"}
        </p>
      ) : analytics.recentActivity.length === 0 ? (
        <p className="py-6 text-sm">No recent user activity.</p>
      ) : (
        <ul className="mt-3 divide-y divide-slate-200/70">
          {analytics.recentActivity.map((event) => (
            <li key={event.id}>
              <Link
                to={`${basePath}/requests/${event.requestId}`}
                className="flex items-start gap-3 rounded-lg py-3 hover:bg-white/70"
              >
                <UserAvatar name={event.actorName} url={event.actorAvatarUrl} small />
                <div className="min-w-0">
                  <strong className="block text-sm">{event.actorName}</strong>
                  <span className="mt-0.5 block text-xs text-slate-600">
                    {activityLabels[event.type] ?? "Updated a service request"}
                  </span>
                  <time
                    dateTime={event.createdAt}
                    className="mt-1 block text-[11px] text-slate-500"
                  >
                    {new Date(event.createdAt).toLocaleString("en-US", {
                      month: "short",
                      day: "numeric",
                      hour: "numeric",
                      minute: "2-digit",
                      timeZone: "UTC",
                      timeZoneName: "short",
                    })}
                  </time>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
