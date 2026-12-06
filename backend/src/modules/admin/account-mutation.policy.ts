import type { User } from "../auth/auth.types.js";
import { AppError } from "../../middleware/errors.js";

export function checkAccountTarget(
  actorId: string,
  target: User | undefined,
  email: string,
  action: "delete" | "status" = "delete",
) {
  if (!target) throw new AppError(404, "ACCOUNT_NOT_FOUND", "This account is not available.");
  if (target.id === actorId)
    throw new AppError(
      409,
      action === "delete" ? "SELF_DELETION_FORBIDDEN" : "SELF_STATUS_CHANGE_FORBIDDEN",
      action === "delete"
        ? "You cannot delete your own admin account."
        : "You cannot change your own admin account status.",
    );
  if (target.email !== email)
    throw new AppError(
      409,
      "CONFIRMATION_MISMATCH",
      "The email does not match this account. Review the account details and try again.",
    );
}
