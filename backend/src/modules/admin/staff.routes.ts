import { Router } from "express";
import { z } from "zod";
import type { Config } from "../../config/env.js";
import type { AuthService } from "../auth/auth.service.js";
import { sessionCookie } from "../auth/auth.controller.js";
import { csrfToken, equalSecret } from "../auth/crypto.js";
import { registerSchema } from "../auth/auth.validation.js";
import { WindowLimiter } from "../../middleware/rateLimit.js";
import { AppError } from "../../middleware/errors.js";
import { assertAdmin, type StaffService } from "./staff.service.js";

const createSchema = registerSchema.pick({ fullName: true, email: true, phone: true }).strict();
export function staffRoutes(config: Config, auth: AuthService, staff: StaffService) {
  const router = Router(),
    limiter = new WindowLimiter();
  router.use("/admin/staff", async (req, _res, next) => {
    limiter.take(`staff:${req.ip}`, 60, 60_000);
    const raw = req.cookies?.[sessionCookie(config)];
    const principal = await auth.authenticate(typeof raw === "string" ? raw : undefined);
    assertAdmin(principal);
    if (req.method !== "GET") {
      const supplied = req.get("X-CSRF-Token");
      if (!supplied || !equalSecret(supplied, csrfToken(principal.sessionId, config.CSRF_SECRET)))
        throw new AppError(403, "INVALID_CSRF", "Refresh the page and try again.");
    }
    _res.locals.principal = principal;
    next();
  });
  router.get("/admin/staff", async (req, res) => {
    const page = z.coerce
      .number()
      .int()
      .min(1)
      .max(10_000)
      .parse(req.query.page ?? 1);
    res.json(await staff.list(res.locals.principal, page));
  });
  router.post("/admin/staff", async (req, res) =>
    res.status(201).json(await staff.create(res.locals.principal, createSchema.parse(req.body))),
  );
  router.post("/admin/staff/:id/resend-onboarding", async (req, res) => {
    z.object({}).strict().parse(req.body);
    res.json(await staff.resend(res.locals.principal, z.uuid().parse(req.params.id)));
  });
  return router;
}
