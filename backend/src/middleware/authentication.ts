import type { Request } from "express";
import type { Config } from "../config/env.js";
import type { AuthService } from "../modules/auth/auth.service.js";
import type { Principal } from "../modules/auth/auth.types.js";
import { sessionCookie } from "../modules/auth/auth.controller.js";
import { csrfToken, equalSecret } from "../modules/auth/crypto.js";
import { AppError } from "./errors.js";

export function authenticateRequest(req: Request, config: Config, auth: AuthService) {
  const token = req.cookies?.[sessionCookie(config)];
  return auth.authenticate(typeof token === "string" ? token : undefined);
}
export function requireCsrf(req: Request, principal: Principal, config: Config) {
  const supplied = req.get("X-CSRF-Token");
  if (!supplied || !equalSecret(supplied, csrfToken(principal.sessionId, config.CSRF_SECRET)))
    throw new AppError(403, "INVALID_CSRF", "Refresh the page and try again.");
}
