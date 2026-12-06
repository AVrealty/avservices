import { DashboardHeader } from "@/components/dashboard/DashboardHeader";
import { AdminRecentRequests } from "./AdminRecentRequests";
import type { WorkspaceProps } from "@/types/dashboard";
import { AdminSummaryCards } from "./AdminSummaryCards";
import { AdminServicePulse } from "./AdminServicePulse";
import { AdminOperationsCard } from "./AdminOperationsCard";
import { StaffAccountForm } from "./StaffAccountForm";
import { AdminRequestAnalytics } from "./AdminRequestAnalytics";
import { AdminRecentActivity } from "./AdminRecentActivity";
import { useAdminAnalytics } from "./useAdminAnalytics";

export function AdminOverview({ user, data, basePath }: WorkspaceProps) {
  const analytics = useAdminAnalytics(data.preview);
  return (
    <>
      <DashboardHeader
        title={`Welcome back, ${user.fullName.split(" ")[0]}.`}
        description="Your people and service activity, at a glance."
      />
      <AdminSummaryCards data={data} basePath={basePath} />
      <AdminRequestAnalytics
        resource={analytics}
        underPie={
          <AdminServicePulse
            resource={analytics}
            basePath={basePath}
            previewTotal={data.requests.length}
          />
        }
        staffForm={<StaffAccountForm inline />}
      />
      <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <AdminRecentRequests data={data} basePath={basePath} />
        <AdminRecentActivity resource={analytics} basePath={basePath} />
        <AdminOperationsCard resource={analytics} basePath={basePath} />
      </div>
    </>
  );
}
