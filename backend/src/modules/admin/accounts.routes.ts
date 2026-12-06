import { Router } from "express";
import { z } from "zod";
import type { Config } from "../../config/env.js";
import type { AuthService } from "../auth/auth.service.js";
import type { AccountsService } from "./accounts.service.js";
import { authenticateRequest, requireCsrf } from "../../middleware/authentication.js";
import { WindowLimiter } from "../../middleware/rateLimit.js";
import { assertAdmin } from "./staff.service.js";

const querySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    role: z.enum(["customer", "technician", "staff", "admin"]).optional(),
    status: z.enum(["active", "suspended", "deactivated"]).optional(),
    search: z.string().trim().max(100).optional(),
    includeInactive: z
      .enum(["true", "false"])
      .transform((value) => value === "true")
      .optional(),
  })
  .strict();
export function accountsRoutes(config: Config, auth: AuthService, accounts: AccountsService) {
  const router = Router(),
    limiter = new WindowLimiter();
  router.use(["/admin/accounts", "/admin/overview"], async (req, res, next) => {
    const principal = await authenticateRequest(req, config, auth);
    assertAdmin(principal);
    limiter.take(`account-reads:${principal.user.id}`, 120, 60_000);
    res.locals.principal = principal;
    next();
  });
  router.get("/admin/overview", async (_req, res) =>
    res.json(await accounts.summary(res.locals.principal)),
  );
  router.get("/admin/accounts", async (req, res) =>
    res.json(await accounts.list(res.locals.principal, querySchema.parse(req.query))),
  );
  router.get("/admin/accounts/:id", async (req, res) =>
    res.json({ account: await accounts.get(res.locals.principal, z.uuid().parse(req.params.id)) }),
  );
  router.post("/admin/accounts/:id/delete", async (req, res) => {
    requireCsrf(req, res.locals.principal, config);
    limiter.take(`account-delete:${res.locals.principal.user.id}`, 10, 60_000);
    const { confirmationEmail } = z
      .object({
        confirmationEmail: z.string().trim().toLowerCase().email().max(254),
      })
      .strict()
      .parse(req.body);
    res.json(
      await accounts.remove(res.locals.principal, z.uuid().parse(req.params.id), confirmationEmail),
    );
  });
  router.post("/admin/accounts/:id/status", async (req, res) => {
    requireCsrf(req, res.locals.principal, config);
    limiter.take(`account-status:${res.locals.principal.user.id}`, 30, 60_000);
    const input = z
      .object({
        status: z.enum(["active", "suspended", "deactivated"]),
        confirmationEmail: z.string().trim().toLowerCase().email().max(254),
      })
      .strict()
      .parse(req.body);
    res.json(
      await accounts.setStatus(
        res.locals.principal,
        z.uuid().parse(req.params.id),
        input.status,
        input.confirmationEmail,
      ),
    );
  });
  return router;
}
