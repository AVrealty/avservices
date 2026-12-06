import type { Principal } from "../auth/auth.types.js";

export function safeUser(principal: Principal) {
  const u = principal.user;
  return {
    id: u.id,
    fullName: u.fullName,
    email: u.email,
    phone: u.phone,
    secondaryPhone: u.secondaryPhone ?? null,
    avatarUrl: principal.avatarUrl ?? null,
    role: u.role,
    emailVerified: u.emailVerifiedAt !== null,
    emailVerificationRequired: u.role !== "staff",
    ...(u.role === "technician" ? { technicianStatus: principal.technicianStatus } : {}),
  };
}
