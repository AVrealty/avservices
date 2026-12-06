import type { AuthUser } from "@/services/auth";

export type WebsiteLink = { href: string; label: string; icon: string };

export function accountNavigation(user: AuthUser, basePath = `/${user.role}`) {
  if (user.role === "technician") {
    const verification =
      user.technicianStatus !== "verified"
        ? [{ href: `${basePath}/verification`, label: "Verification", icon: "shield" }]
        : [];
    return {
      primary: [
        { href: "/services", label: "Services", icon: "grid" },
        { href: `${basePath}/jobs`, label: "Assigned jobs", icon: "tool" },
        { href: `${basePath}/schedule`, label: "My schedule", icon: "calendar" },
        ...verification,
      ],
      quick: [
        { href: "/services", label: "Services", icon: "grid" },
        { href: `${basePath}/jobs`, label: "Jobs", icon: "tool" },
        { href: `${basePath}/schedule`, label: "Schedule", icon: "calendar" },
        ...verification,
        { href: `${basePath}/profile`, label: "Account", icon: "user" },
      ],
      action: { href: `${basePath}/jobs`, label: "View jobs" },
    };
  }
  return {
    primary: [
      { href: "/services", label: "Services", icon: "grid" },
      { href: `${basePath}/requests`, label: "My requests", icon: "clipboard" },
      { href: `${basePath}/estimates`, label: "Estimates", icon: "document" },
      { href: `${basePath}/appointments`, label: "Appointments", icon: "calendar" },
    ],
    quick: [
      { href: "/", label: "Home", icon: "home" },
      { href: "/services", label: "Services", icon: "grid" },
      { href: `${basePath}/requests`, label: "Requests", icon: "clipboard" },
      { href: `${basePath}/estimates`, label: "Estimates", icon: "document" },
      { href: `${basePath}/appointments`, label: "Appointments", icon: "calendar" },
    ],
    action: { href: "/request-service", label: "Request a service" },
  };
}
