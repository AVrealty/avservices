import { Link } from "react-router-dom";
import { UserAvatar } from "@/components/dashboard/UserAvatar";
import type { StaffOverviewData } from "./staffOverviewTypes";
import { StaffTechnicianAssignments } from "./StaffTechnicianAssignments";

const labels: Record<string, string> = {
  submitted: "Submitted a request",
  review_started: "Started a review",
  assignment_created: "Assigned a technician",
  appointment_scheduled: "Scheduled a visit",
  inspection_submitted: "Submitted an inspection",
  completion_submitted: "Submitted completed work",
  estimate_sent: "Sent an estimate",
  estimate_approved: "Approved an estimate",
  repair_started: "Started service work",
  customer_completion_confirmed: "Confirmed completed work",
};

export function StaffOverviewActivity({
  data,
  basePath,
}: {
  data: StaffOverviewData;
  basePath: string;
}) {
  return (
    <div className="grid min-w-0 gap-4 xl:grid-cols-2">
      <section className="min-w-0 rounded-xl border border-line bg-white p-5">
        <h2 className="text-base font-bold">Recent activity</h2>
        <ul className="mt-3 divide-y divide-slate-200/70">
          {data.activity.map((event) => (
            <li key={event.id}>
              <Link
                to={`${basePath}/requests/${event.requestId}`}
                className="flex gap-3 rounded-lg py-3 hover:bg-white/70"
              >
                <UserAvatar name={event.actorName} url={event.actorAvatarUrl} small />
                <div>
                  <strong className="text-sm">{event.actorName}</strong>
                  <p className="text-xs">{labels[event.type] ?? "Updated a request"}</p>
                  <time dateTime={event.createdAt} className="text-[11px] text-slate-500">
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
        {!data.activity.length && <p className="py-6 text-sm">No recorded service activity yet.</p>}
      </section>
      <StaffTechnicianAssignments technicians={data.technicians} basePath={basePath} />
    </div>
  );
}
