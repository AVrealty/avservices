import type { Principal, Role } from "../auth/auth.types.js";
import { safeUser } from "../users/users.serializer.js";
import { AppError } from "../../middleware/errors.js";

export const dashboardPath = (role: Role) => `/${role}/dashboard`;
export function dashboard(principal: Principal, role: Role) {
  if (principal.user.role !== role)
    throw new AppError(403, "FORBIDDEN", "This dashboard is not available for your role.");
  return {
    user: safeUser(principal),
    message: `You are authorized as ${principal.user.fullName} with role '${role}'.`,
    ...(role === "technician"
      ? {
          verificationMessage:
            principal.technicianStatus === "verified"
              ? "View your assigned services and planned inspection visits."
              : "You are not verified. Staff approval is required before you can receive assignments.",
        }
      : {}),
  };
}
