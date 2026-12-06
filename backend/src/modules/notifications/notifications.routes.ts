import { Router } from "express";
import { z } from "zod";
import type { AuthService } from "../auth/auth.service.js";
import type { Config } from "../../config/env.js";
import { authenticateRequest, requireCsrf } from "../../middleware/authentication.js";
import { WindowLimiter } from "../../middleware/rateLimit.js";
import { pageQuery } from "../work/work.validation.js";
import type { createNotificationsRepository } from "./notifications.repository.js";

export function notificationsRoutes(
  config: Config,
  auth: AuthService,
  repo: ReturnType<typeof createNotificationsRepository>,
) {
  const router = Router(),
    limiter = new WindowLimiter();
  router.use("/notifications", async (req, res, next) => {
    const principal = await authenticateRequest(req, config, auth);
    limiter.take(`notifications:${principal.user.id}`, 120, 60_000);
    if (!["GET", "HEAD"].includes(req.method)) requireCsrf(req, principal, config);
    res.locals.principal = principal;
    next();
  });
  router.get("/notifications", async (req, res) => {
    const { page, limit } = pageQuery.parse(req.query);
    res.json(await repo.list(res.locals.principal, page, limit, new Date()));
  });
  router.post("/notifications/read-all", async (req, res) => {
    const body = z
      .object({ before: z.iso.datetime({ offset: true }) })
      .strict()
      .parse(req.body);
    await repo.readAll(res.locals.principal, new Date(body.before), new Date());
    res.json({ message: "Notifications marked as read." });
  });
  router.post("/notifications/:id/read", async (req, res) => {
    z.object({}).strict().parse(req.body);
    await repo.read(res.locals.principal, z.uuid().parse(req.params.id), new Date());
    res.json({ message: "Notification marked as read." });
  });
  return router;
}
