import { Router, json } from "express";
import { z } from "zod";
import type { Config } from "../../config/env.js";
import type { AuthService } from "../auth/auth.service.js";
import type { AssignmentsService } from "./assignments.service.js";
import type { Action } from "./assignments.types.js";
import { authenticateRequest, requireCsrf } from "../../middleware/authentication.js";
import { AppError } from "../../middleware/errors.js";
import { WindowLimiter } from "../../middleware/rateLimit.js";

export function assignmentsRoutes(config: Config, auth: AuthService, service: AssignmentsService) {
  const router = Router(),
    limiter = new WindowLimiter();
  router.use(
    [
      "/staff/technicians",
      "/staff/assignments",
      "/staff/appointments",
      "/staff/requests/:id/assignments",
      "/admin/assignments",
      "/technician/jobs",
      "/technician/job-summary",
      "/technician/appointments",
      "/customer/appointments",
    ],
    async (req, res, next) => {
      const principal = await authenticateRequest(req, config, auth);
      const role = req.originalUrl
        .match(/\/v1\/(staff|admin|technician|customer)\//i)?.[1]
        .toLowerCase();
      if (role !== principal.user.role)
        throw new AppError(
          403,
          "FORBIDDEN",
          "This service workspace is not available for your role.",
        );
      if (!["GET", "HEAD"].includes(req.method)) {
        if (role !== "staff")
          throw new AppError(403, "FORBIDDEN", "This service workspace is read-only.");
        requireCsrf(req, principal, config);
        limiter.take(`assignment-write:${principal.user.id}`, 60, 15 * 60_000);
      }
      limiter.take(`assignment-read:${principal.user.id}`, 180, 60_000);
      res.locals.principal = principal;
      next();
    },
  );
  router.use(json({ limit: "16kb", strict: true }));
  router.get("/staff/technicians", async (req, res) =>
    res.json(await service.directory(res.locals.principal, req.query)),
  );
  router.get("/staff/requests/:id/assignments", async (req, res) =>
    res.json(await service.forRequest(res.locals.principal, z.uuid().parse(req.params.id))),
  );
  for (const role of ["staff", "admin"])
    router.get(`/${role}/assignments`, async (req, res) =>
      res.json(await service.assignments(res.locals.principal, req.query)),
    );
  for (const role of ["staff", "technician", "customer"])
    router.get(`/${role}/appointments`, async (req, res) =>
      res.json(await service.appointments(res.locals.principal, req.query)),
    );
  router.get("/technician/jobs", async (req, res) =>
    res.json(await service.jobs(res.locals.principal, req.query)),
  );
  router.get("/technician/jobs/:id", async (req, res) =>
    res.json(await service.job(res.locals.principal, z.uuid().parse(req.params.id))),
  );
  router.get("/technician/job-summary", async (_req, res) =>
    res.json(await service.summary(res.locals.principal)),
  );
  const actions: [string, Action][] = [
    ["/staff/requests/:id/assignments", "assign"],
    ["/staff/assignments/:id/reassign", "reassign"],
    ["/staff/assignments/:id/end", "end"],
    ["/staff/assignments/:id/appointments", "schedule"],
    ["/staff/appointments/:id/reschedule", "reschedule"],
    ["/staff/appointments/:id/cancel", "cancel"],
  ];
  for (const [path, action] of actions)
    router.post(path, async (req, res) =>
      res.json(
        await service.mutate(res.locals.principal, action, z.uuid().parse(req.params.id), req.body),
      ),
    );
  return router;
}
