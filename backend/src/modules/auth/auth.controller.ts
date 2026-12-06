import type { Response } from "express";
import type { Config } from "../../config/env.js";
import { csrfToken } from "./crypto.js";
import { safeUser } from "../users/users.serializer.js";
import { dashboardPath } from "../dashboard/dashboard.service.js";
import type { Principal } from "./auth.types.js";

export const sessionCookie = (config: Config) =>
  config.NODE_ENV === "production" ? "__Host-av_session" : "av_session_dev";
export const bindingCookie = (config: Config) =>
  config.NODE_ENV === "production" ? "__Host-av_oauth" : "av_oauth_dev";
export const cookieOptions = (config: Config) => ({
  httpOnly: true,
  secure: config.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
});
export function sessionResponse(principal: Principal, config: Config) {
  return {
    user: safeUser(principal),
    csrfToken: csrfToken(principal.sessionId, config.CSRF_SECRET),
    dashboardPath: dashboardPath(principal.user.role),
    passwordChangeRequired: Boolean(principal.passwordChangeOnly || principal.mustChangePassword),
    nextPath:
      principal.passwordChangeOnly || principal.mustChangePassword
        ? "/change-password"
        : dashboardPath(principal.user.role),
  };
}
export function setSession(
  res: Response,
  config: Config,
  session: { raw: string; expiresAt: Date },
) {
  res.cookie(sessionCookie(config), session.raw, {
    ...cookieOptions(config),
    expires: session.expiresAt,
  });
}
