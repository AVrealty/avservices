import { Link } from "react-router-dom";
import { Icon } from "@/components/common/Icon";
import { ButtonLink } from "@/components/common/ButtonLink";
import { DashboardHeader } from "./DashboardHeader";
import { RequestList } from "./RequestList";
import { EmptyState } from "./EmptyState";
import { workspaceDescriptions } from "@/config/dashboard";
import type { WorkspaceProps } from "@/types/dashboard";
import { AdminOverview } from "@/pages/admin/AdminOverview";

export function DashboardOverview({ user, data, basePath }: WorkspaceProps) {
  if (user.role === "admin") return <AdminOverview user={user} data={data} basePath={basePath} />;
  const customer = user.role === "customer",
    technician = user.role === "technician";
  const stats = customer
    ? [
        {
          label: "Active requests",
          icon: "clipboard",
          value: data.requests.filter((r) => r.status !== "Closed").length,
          href: "requests",
          note: "Work in progress",
        },
        {
          label: "Awaiting your approval",
          icon: "document",
          value: data.requests.filter((r) => r.status === "Awaiting approval").length,
          href: "estimates",
          note: "Estimates to review",
        },
        {
          label: "Upcoming visits",
          icon: "calendar",
          value: data.requests.filter((r) => r.appointment && r.status !== "Closed").length,
          href: "appointments",
          note: "Inspection and repair",
        },
        {
          label: "Completed services",
          icon: "check",
          value: data.requests.filter((r) => r.status === "Closed").length,
          href: "requests",
          note: "Your service history",
        },
      ]
    : technician
      ? [
          {
            label: "Assigned jobs",
            icon: "tool",
            value: data.requests.filter((r) => r.status !== "Closed").length,
            href: "jobs",
            note: "Your current workload",
          },
          {
            label: "Scheduled visits",
            icon: "calendar",
            value: data.requests.filter((r) => r.appointment && r.status !== "Closed").length,
            href: "schedule",
            note: "Your next appointments",
          },
          {
            label: "Inspections",
            icon: "clipboard",
            value: data.requests.filter((r) => r.status === "Inspection scheduled").length,
            href: "jobs",
            note: "Findings to document",
          },
          {
            label: "In review",
            icon: "shield",
            value: data.requests.filter((r) => r.status === "Awaiting verification").length,
            href: "jobs",
            note: "Completion reports",
          },
        ]
      : [
          {
            label: "New requests",
            icon: "clipboard",
            value: data.requests.filter((r) => r.status === "Under review").length,
            href: "requests",
            note: "Ready for staff review",
          },
          {
            label: "Scheduled visits",
            icon: "calendar",
            value: data.requests.filter((r) => r.appointment && r.status !== "Closed").length,
            href: "calendar",
            note: "Across the team",
          },
          {
            label: "Technician reviews",
            icon: "users",
            value: data.people.filter((p) => p.technicianStatus === "unverified").length,
            href: "technicians",
            note: "Accounts awaiting review",
          },
          {
            label: "Completion reviews",
            icon: "shield",
            value: data.requests.filter((r) => r.status === "Awaiting verification").length,
            href: "reviews",
            note: "Reports to verify",
          },
        ];
  const appointment = data.requests.find((r) => r.appointment && r.status !== "Closed");
  return (
    <>
      <DashboardHeader
        title={`Good to see you, ${user.fullName.split(" ")[0]}.`}
        description={workspaceDescriptions[user.role]}
      >
        {customer ? (
          <ButtonLink href="/request-service" className="gap-3 text-sm">
            <Icon name="plus" className="size-4" />
            Request a service
          </ButtonLink>
        ) : (
          <Link
            to={`${basePath}/${technician ? "schedule" : "calendar"}`}
            className="inline-flex items-center gap-2 rounded-lg border border-line bg-white px-4 py-3 text-sm font-medium"
          >
            <Icon name="calendar" className="size-4" />
            View schedule
          </Link>
        )}
      </DashboardHeader>
      <div className="mb-8 grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => (
          <Link
            key={stat.label}
            to={`${basePath}/${stat.href}`}
            className="group rounded-xl border border-line bg-white p-5 transition-colors hover:border-slate-400"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm text-slate-600">{stat.label}</span>
              <Icon
                name={stat.icon}
                className="size-[18px] text-slate-400 group-hover:text-brand"
              />
            </div>
            <strong className="mt-4 block text-3xl font-semibold tracking-tight">
              {data.preview ? stat.value : "—"}
            </strong>
            <span className="mt-2 block text-xs text-slate-500">{stat.note}</span>
          </Link>
        ))}
      </div>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <RequestList
          records={data.requests}
          basePath={basePath}
          preview={data.preview}
          compact
          technician={technician}
        />
        <div className="space-y-6">
          <section className="overflow-hidden rounded-xl border border-line bg-white">
            <h2 className="border-b border-line px-5 py-5 text-lg">
              {customer
                ? "Your next visit"
                : technician
                  ? "Next appointment"
                  : "Next scheduled visit"}
            </h2>
            {appointment?.appointment ? (
              <div className="p-5">
                <span className="inline-flex rounded-md bg-slate-100 px-3 py-2 text-xs font-medium">
                  {new Intl.DateTimeFormat("en-US", {
                    timeZone: "America/Chicago",
                    month: "short",
                    day: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  }).format(new Date(appointment.appointment.startsAt))}{" "}
                  CT
                </span>
                <h3 className="mt-4 text-base">{appointment.title}</h3>
                <p className="mt-2 text-sm">
                  {appointment.appointment.kind} · {appointment.city}
                </p>
                <Link
                  to={`${basePath}/${technician ? "jobs" : "requests"}/${appointment.id}`}
                  className="mt-5 inline-flex items-center gap-2 text-sm font-medium text-brand"
                >
                  Appointment details
                  <Icon name="arrow" className="size-4" />
                </Link>
              </div>
            ) : (
              <EmptyState
                title="Nothing scheduled to display"
                description="Your appointments will appear here once scheduling is available."
                icon="calendar"
              />
            )}
          </section>
          <section className="rounded-xl bg-navy p-6 text-white">
            <Icon name={customer ? "home" : "process"} className="mb-5 size-7 text-rose-300" />
            <h2 className="text-xl">
              {customer ? "Home care, with a clear plan." : "Every step, accounted for."}
            </h2>
            <p className="mt-3 text-sm text-slate-300">
              {customer
                ? "Review your estimate before work begins. Your approval keeps every repair on the same page."
                : "Inspection first. Customer approval before repair. Staff verification before closure."}
            </p>
            <Link
              to={`${basePath}/${customer ? "estimates" : technician ? "jobs" : "requests"}`}
              className="mt-5 inline-flex items-center gap-2 text-sm font-medium text-white"
            >
              {customer ? "View estimates" : "View work"}
              <Icon name="arrow" className="size-4" />
            </Link>
          </section>
        </div>
      </div>
    </>
  );
}
