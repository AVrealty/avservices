import { Router } from "express";
import { z } from "zod";
import type { Config } from "../../config/env.js";
import type { AuthService } from "../auth/auth.service.js";
import type { ProfileService } from "./profile.service.js";
import type { AccountSecurityService } from "./account-security.service.js";
import { authenticateRequest, requireCsrf } from "../../middleware/authentication.js";
import { WindowLimiter } from "../../middleware/rateLimit.js";
import { changePasswordSchema, email, verificationSchema } from "../auth/auth.validation.js";

export function accountSecurityRoutes(
  config: Config,
  auth: AuthService,
  profiles: ProfileService,
  security: AccountSecurityService,
) {
  const router = Router(),
    limiter = new WindowLimiter();
  router.use("/profile", async (req, res, next) => {
    const principal = await authenticateRequest(req, config, auth);
    limiter.take(`account-security:${principal.user.id}`, 60, 60000);
    if (req.method !== "GET") requireCsrf(req, principal, config);
    res.locals.principal = principal;
    next();
  });
  router.get("/profile/security", async (_req, res) =>
    res.json(await security.settings(res.locals.principal)),
  );
  router.post("/profile/password", async (req, res) => {
    const input = changePasswordSchema.parse(req.body);
    await security.changePassword(res.locals.principal, input.currentPassword, input.newPassword);
    res.json({ message: "Password updated. Your other sessions have been signed out." });
  });
  router.post("/profile/email/request", async (req, res) => {
    const input = z.object({ email }).strict().parse(req.body);
    await security.requestEmail(res.locals.principal, input.email);
    res.json({
      message:
        "Verification codes sent to your current and new email addresses. They expire in 10 minutes.",
    });
  });
  router.post("/profile/email/confirm", async (req, res) => {
    const input = z
      .object({
        email,
        currentCode: verificationSchema.shape.code,
        newCode: verificationSchema.shape.code,
      })
      .strict()
      .parse(req.body);
    await security.confirmEmail(
      res.locals.principal,
      input.email,
      input.currentCode,
      input.newCode,
    );
    res.json({
      user: await profiles.get(res.locals.principal),
      message: "Email updated and verified. Your other sessions have been signed out.",
    });
  });
  return router;
}
