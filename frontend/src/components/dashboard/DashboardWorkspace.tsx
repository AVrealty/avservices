import { Link, Navigate, useLocation } from "react-router-dom";
import { DashboardOverview } from "./DashboardOverview";
import { DashboardHeader } from "./DashboardHeader";
import { RequestList } from "./RequestList";
import { RequestDetail } from "./RequestDetail";
import { ScheduleView } from "./ScheduleView";
import { DirectoryView } from "./DirectoryView";
import { ProfileView } from "./ProfileView";
import { EstimatesView } from "./EstimatesView";
import { TechnicianVerificationPage } from "@/pages/technician/TechnicianVerificationPage";
import { dashboardNavigation } from "@/config/dashboard";
import type { WorkspaceProps } from "@/types/dashboard";
import { TechnicianAssignmentsPage } from "@/pages/admin/TechnicianAssignmentsPage";
import { StaffOverview } from "@/pages/staff/StaffOverview";
import { StaffTechnicianSchedulePage } from "@/pages/staff/StaffTechnicianSchedulePage";
import { Fragment, lazy, Suspense, useDeferredValue } from "react";
import type { Location } from "react-router-dom";
import { PageLoadingSkeleton } from "@/components/common/PageLoadingSkeleton";
const LiveRequests = lazy(() =>
  import("./LiveRequests").then((module) => ({ default: module.LiveRequests })),
);
const LiveTechnicianJobs = lazy(() =>
  import("./LiveTechnicianJobs").then((module) => ({ default: module.LiveTechnicianJobs })),
);
const LiveAppointmentsPage = lazy(() =>
  import("./LiveAppointmentsPage").then((module) => ({ default: module.LiveAppointmentsPage })),
);
const LiveAssignmentsPage = lazy(() =>
  import("@/pages/admin/LiveAssignmentsPage").then((module) => ({
    default: module.LiveAssignmentsPage,
  })),
);
const TechnicianDirectoryPage = lazy(() =>
  import("@/pages/staff/TechnicianDirectoryPage").then((module) => ({
    default: module.TechnicianDirectoryPage,
  })),
);
const WorkDirectory = lazy(() =>
  import("@/components/work/WorkDirectory").then((module) => ({ default: module.WorkDirectory })),
);

const CustomerRequestPage = lazy(() =>
  import("@/pages/customer/CustomerRequestPage").then((module) => ({
    default: module.CustomerRequestPage,
  })),
);
const CustomerEstimatePage = lazy(() =>
  import("@/pages/customer/CustomerEstimatePage").then((module) => ({
    default: module.CustomerEstimatePage,
  })),
);
const CustomerAppointmentPage = lazy(() =>
  import("@/pages/customer/CustomerAppointmentPage").then((module) => ({
    default: module.CustomerAppointmentPage,
  })),
);
const CustomerAppointmentsPage = lazy(() =>
  import("@/pages/customer/CustomerAppointmentsPage").then((module) => ({
    default: module.CustomerAppointmentsPage,
  })),
);

export function DashboardWorkspace(props: WorkspaceProps) {
  const location = useLocation();
  const deferredLocation = useDeferredValue(location);
  return (
    <>
      <Suspense fallback={<PageLoadingSkeleton />}>
        <WorkspaceContent {...props} location={deferredLocation} />
      </Suspense>
    </>
  );
}

function WorkspaceContent({ location, ...props }: WorkspaceProps & { location: Location }) {
  const { pathname, search } = location;
  const { user, basePath, data } = props;
  const segments = pathname
    .slice(basePath.length + 1)
    .split("/")
    .filter(Boolean);
  const [section = "dashboard", id] = segments;
  if (user.role === "technician" && section === "dashboard" && !id)
    return <Navigate to={`${basePath}/jobs${search}`} replace />;
  if (user.role === "admin" && section === "team")
    return <Navigate to={`${basePath}/assignments`} replace />;
  const known =
    section === "profile" ||
    (user.role === "staff" && ["calendar", "schedule"].includes(section)) ||
    dashboardNavigation[user.role].some((item) => item.path === section);
  const record = data.requests.find((item) => item.id === id);
  const notFound = (
    <div className="rounded-xl border border-line bg-white p-8">
      <DashboardHeader
        title="Page not available"
        description="This page or service record isn’t available in your workspace."
      />
      <Link to={`${basePath}/dashboard`} className="text-sm font-medium text-brand underline">
        Back to overview
      </Link>
    </div>
  );
  if (
    !known ||
    segments.length > 2 ||
    (id &&
      ![
        "requests",
        "jobs",
        ...(user.role === "customer" ? ["estimates", "appointments"] : []),
      ].includes(section))
  )
    return notFound;
  if (!data.preview && user.role === "customer" && (id || section === "appointments"))
    return (
      <Fragment>
        {section === "estimates" && id ? (
          <CustomerEstimatePage key={id} id={id} />
        ) : section === "appointments" ? (
          id ? (
            <CustomerAppointmentPage key={id} id={id} />
          ) : (
            <CustomerAppointmentsPage />
          )
        ) : (
          <CustomerRequestPage key={id} id={id!} />
        )}
      </Fragment>
    );
  if (
    user.role === "technician" &&
    ["jobs", "schedule"].includes(section) &&
    user.technicianStatus !== "verified"
  )
    return <TechnicianVerificationPage user={user} />;
  if (!data.preview && user.role === "technician" && ["jobs", "schedule"].includes(section)) {
    return (
      <Fragment>
        {section === "schedule" ? (
          <CustomerAppointmentsPage role="technician" />
        ) : (
          <LiveTechnicianJobs id={id} />
        )}
      </Fragment>
    );
  }
  if (
    !data.preview &&
    !id &&
    ((user.role === "staff" && section === "calendar") ||
      (user.role === "customer" && section === "appointments"))
  )
    return (
      <Fragment>
        <LiveAppointmentsPage role={user.role} />
      </Fragment>
    );
  if (!data.preview && !id && user.role === "admin" && section === "assignments")
    return (
      <Fragment>
        <LiveAssignmentsPage />
      </Fragment>
    );
  if (!data.preview && !id && user.role === "staff" && section === "technicians")
    return (
      <Fragment>
        <TechnicianDirectoryPage />
      </Fragment>
    );
  if (!data.preview && !id && user.role === "staff" && section === "schedule")
    return <StaffTechnicianSchedulePage />;
  if (
    !data.preview &&
    !id &&
    ((["staff", "customer"].includes(user.role) && section === "estimates") ||
      (user.role === "staff" && ["inspections", "reviews"].includes(section)))
  )
    return (
      <Fragment>
        <WorkDirectory
          key={section}
          role={user.role}
          kind={
            section === "estimates"
              ? "estimates"
              : section === "inspections"
                ? "inspection"
                : "completion"
          }
        />
      </Fragment>
    );
  if (
    !data.preview &&
    user.role !== "technician" &&
    (section === "requests" || (section === "dashboard" && user.role === "customer"))
  )
    return (
      <Fragment>
        <LiveRequests user={user} id={id} overview={section === "dashboard"} />
      </Fragment>
    );
  if (id) return record ? <RequestDetail key={record.id} {...props} record={record} /> : notFound;
  if (section === "dashboard" && user.role === "staff") return <StaffOverview {...props} />;
  if (section === "dashboard") return <DashboardOverview {...props} />;
  if (section === "profile") return <ProfileView {...props} />;
  if (section === "assignments") return <TechnicianAssignmentsPage {...props} />;
  if (section === "verification") return <TechnicianVerificationPage user={user} />;
  if (["calendar", "schedule", "appointments"].includes(section))
    return <ScheduleView {...props} />;
  if (["technicians", "customers", "accounts"].includes(section))
    return (
      <DirectoryView
        key={section}
        {...props}
        section={section as "technicians" | "customers" | "accounts"}
      />
    );
  if (section === "estimates") return <EstimatesView {...props} />;
  const reviews = section === "reviews";
  return (
    <>
      <DashboardHeader
        title={
          reviews
            ? "Completion reviews"
            : section === "jobs"
              ? "Assigned jobs"
              : user.role === "customer"
                ? "My requests"
                : user.role === "admin"
                  ? "Service requests"
                  : "Service requests"
        }
        description={
          reviews
            ? "Review completed work before a service request is closed."
            : section === "jobs"
              ? "Only work assigned to you belongs in this workspace."
              : user.role === "customer"
                ? "Follow your home’s repairs from the first request to completion."
                : user.role === "admin"
                  ? "Read-only request information and progress. Staff manage service operations."
                  : "Review requests, coordinate assignments, and keep the next step moving."
        }
      />
      <RequestList
        key={section}
        records={
          reviews
            ? data.requests.filter((item) => item.status === "Awaiting verification")
            : data.requests
        }
        basePath={basePath}
        preview={data.preview}
        technician={user.role === "technician"}
      />
    </>
  );
}
