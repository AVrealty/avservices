import { Router, json } from "express";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { z } from "zod";
import type { Config } from "../../config/env.js";
import type { AuthService } from "../auth/auth.service.js";
import type { RequestsService } from "./requests.service.js";
import { authenticateRequest, requireCsrf } from "../../middleware/authentication.js";
import { WindowLimiter } from "../../middleware/rateLimit.js";
import { requestRole } from "./requests.policy.js";
import { prioritySchema } from "./requests.validation.js";
import { AppError } from "../../middleware/errors.js";
import { requestReadRole } from "../assignments/assignments.scope.js";

export function requestsRoutes(config: Config, auth: AuthService, service: RequestsService) {
  const router = Router(),
    limiter = new WindowLimiter();
  router.get("/services", async (_req, res) => res.json(await service.catalogue()));
  router.use(
    [
      "/requests",
      "/request-uploads",
      "/customer/requests",
      "/customer/request-summary",
      "/staff/requests",
      "/staff/request-summary",
      "/admin/requests",
      "/admin/request-summary",
    ],
    async (req, res, next) => {
      const principal = await authenticateRequest(req, config, auth);
      if (
        ["GET", "HEAD"].includes(req.method) &&
        /^\/api\/v1\/requests\/[^/]+\/attachments\/[^/]+\/content\/?$/i.test(
          req.originalUrl.split("?")[0],
        )
      )
        requestReadRole(principal);
      else requestRole(principal, "reader");
      const role = req.originalUrl.match(/\/v1\/(customer|staff|admin)\//i)?.[1].toLowerCase();
      if (role && role !== principal.user.role)
        throw new AppError(
          403,
          "FORBIDDEN",
          "This request workspace is not available for your role.",
        );
      limiter.take(`request-read:${principal.user.id}`, 180, 60_000);
      if (!["GET", "HEAD"].includes(req.method)) {
        requireCsrf(req, principal, config);
        limiter.take(`request-write:${principal.user.id}`, 60, 15 * 60_000);
      }
      res.locals.principal = principal;
      next();
    },
  );
  router.post("/requests", json({ limit: "128kb", strict: true }), async (req, res) => {
    limiter.take(`request-submit:${res.locals.principal.user.id}`, 20, 3_600_000);
    const result = await service.create(res.locals.principal, req.body);
    res.status(result.replayed ? 200 : 201).json(result);
  });
  router.use(["/request-uploads", "/staff/requests"], json({ limit: "16kb", strict: true }));
  for (const role of ["customer", "staff", "admin"]) {
    router.get(`/${role}/requests`, async (req, res) =>
      res.json(await service.list(res.locals.principal, req.query)),
    );
    router.get(`/${role}/requests/:id`, async (req, res) =>
      res.json(await service.detail(res.locals.principal, z.uuid().parse(req.params.id))),
    );
    router.get(`/${role}/request-summary`, async (req, res) => {
      const analytics = z.enum(["true", "false"]).optional().parse(req.query.analytics);
      res.json(
        await service.counts(
          res.locals.principal,
          ["admin", "staff"].includes(role) && analytics === "true",
        ),
      );
    });
  }
  router.post("/staff/requests/:id/start-review", async (req, res) => {
    const input = z
      .object({ expectedVersion: z.number().int().positive(), priority: prioritySchema.optional() })
      .strict()
      .parse(req.body);
    res.json(
      await service.review(
        res.locals.principal,
        z.uuid().parse(req.params.id),
        input.expectedVersion,
        input.priority,
      ),
    );
  });
  router.post("/request-uploads", async (req, res) => {
    limiter.take(`request-upload:${res.locals.principal.user.id}`, 40, 3_600_000);
    res.json(await service.issue(res.locals.principal, req.body));
  });
  for (const action of ["complete", "discard"] as const) {
    router.post(`/request-uploads/:id/${action}`, async (req, res) => {
      z.object({}).strict().parse(req.body);
      res.json(await service[action](res.locals.principal, z.uuid().parse(req.params.id)));
    });
  }
  router.get("/requests/:id/attachments/:attachmentId/content", async (req, res, next) => {
    const { response, mimeType, filename } = await service.content(
      res.locals.principal,
      z.uuid().parse(req.params.id),
      z.uuid().parse(req.params.attachmentId),
      req.get("Range"),
    );
    res
      .status(response.status)
      .set("Content-Type", mimeType)
      .set("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(filename)}`)
      .set("Cache-Control", "private, no-store");
    for (const name of ["content-length", "content-range", "accept-ranges"]) {
      const value = response.headers.get(name);
      if (value) res.set(name, value);
    }
    if (!response.body || response.status === 416 || req.method === "HEAD") {
      await response.body?.cancel();
      res.end();
      return;
    }
    try {
      await pipeline(
        Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]),
        res,
      );
    } catch (error) {
      if (!res.headersSent) next(error);
      else res.destroy();
    }
  });
  return router;
}
