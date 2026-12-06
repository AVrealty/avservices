import type { Role } from "@/services/auth";

export type DashboardLink = { path: string; label: string; icon: string };
const overview = { path: "dashboard", label: "Overview", icon: "grid" };
const profile = { path: "profile", label: "My profile", icon: "user" };
const operations: DashboardLink[] = [
  { path: "requests", label: "Service requests", icon: "clipboard" },
  { path: "technicians", label: "Technicians", icon: "tool" },
  { path: "estimates", label: "Estimates", icon: "document" },
  { path: "reviews", label: "Completion reviews", icon: "shield" },
];
export const dashboardNavigation: Record<Role, DashboardLink[]> = {
  customer: [
    overview,
    { path: "requests", label: "My requests", icon: "clipboard" },
    { path: "estimates", label: "Estimates", icon: "document" },
    { path: "appointments", label: "Appointments", icon: "calendar" },
    profile,
  ],
  technician: [
    { path: "jobs", label: "Assigned jobs", icon: "tool" },
    { path: "schedule", label: "My schedule", icon: "calendar" },
    { path: "verification", label: "Verification", icon: "shield" },
    profile,
  ],
  staff: [overview, ...operations, profile],
  admin: [
    overview,
    { path: "accounts", label: "User Management", icon: "users" },
    { path: "requests", label: "Service Requests", icon: "clipboard" },
    { path: "assignments", label: "Assigned Technicians", icon: "tool" },
  ],
};
export const roleLabels: Record<Role, string> = {
  customer: "Customer",
  technician: "Technician",
  staff: "Staff",
  admin: "Admin",
};
export const workspaceDescriptions: Record<Role, string> = {
  customer: "A little less to worry about. Keep your home’s service requests in one place.",
  technician: "Your assignments, appointments, and next steps, all in one place.",
  staff: "Keep service moving, from the first request to the final review.",
  admin: "Manage staff accounts and user access across AV Services.",
};
export const emptyWorkspaceData = { requests: [], people: [], preview: false };
export const requestStages = [
  "Request received",
  "Staff review",
  "Assignment",
  "Inspection",
  "Estimate",
  "Customer approval",
  "Parts ready",
  "Repair",
  "Completion review",
  "Closed",
];
