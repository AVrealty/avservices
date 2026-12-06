import { Router, json } from "express";
import { z } from "zod";
import type { Config } from "../../config/env.js";
import type { AuthService } from "../auth/auth.service.js";
import type { CustomerService } from "./customer.service.js";
import { authenticateRequest, requireCsrf } from "../../middleware/authentication.js";
import { workRole } from "../work/work.policy.js";
import { WindowLimiter } from "../../middleware/rateLimit.js";

export function customerRoutes(config: Config, auth: AuthService, service: CustomerService) {
  const router = Router(),
    limiter = new WindowLimiter();
  router.use(
    [
      "/customer/requests/:id/overview",
      "/customer/requests/:id/sections/:section",
      "/customer/estimates/:id",
      "/customer/appointments/:id",
      "/customer/requests/:id/actions",
    ],
    async (req, res, next) => {
      const principal = await authenticateRequest(req, config, auth);
      workRole(principal, ["customer"]);
      limiter.take(`customer-read:${principal.user.id}`, 180, 60_000);
      if (!["GET", "HEAD"].includes(req.method)) {
        requireCsrf(req, principal, config);
        limiter.take(`customer-write:${principal.user.id}`, 120, 15 * 60_000);
      }
      res.locals.principal = principal;
      next();
    },
  );
  router.use("/customer/requests/:id/actions", json({ limit: "16kb", strict: true }));
  router.get("/customer/requests/:id/overview", async (req, res) =>
    res.json(await service.reads.overview(res.locals.principal, z.uuid().parse(req.params.id))),
  );
  router.get("/customer/requests/:id/sections/:section", async (req, res) => {
    const kind = z
      .enum([
        "details",
        "attachments",
        "assignments",
        "estimates",
        "visits",
        "history",
        "completions",
      ])
      .parse(req.params.section);
    const query = z
      .object({
        before: z.coerce.number().int().positive().max(2147483647).optional(),
        page: z.coerce.number().int().min(1).max(1000).default(1),
      })
      .strict()
      .parse(req.query);
    res.json(
      await service.reads.section(
        res.locals.principal,
        z.uuid().parse(req.params.id),
        kind,
        query.before,
        query.page,
      ),
    );
  });
  router.get("/customer/estimates/:id", async (req, res) =>
    res.json(await service.reads.estimate(res.locals.principal, z.uuid().parse(req.params.id))),
  );
  router.get("/customer/appointments/:id", async (req, res) =>
    res.json(await service.reads.appointment(res.locals.principal, z.uuid().parse(req.params.id))),
  );
  router.post("/customer/requests/:id/actions", async (req, res) =>
    res.json(await service.act(res.locals.principal, z.uuid().parse(req.params.id), req.body)),
  );
  return router;
}
