import { Router, json } from "express";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { z } from "zod";
import type { Config } from "../../config/env.js";
import type { AuthService } from "../auth/auth.service.js";
import type { WorkService } from "./work.service.js";
import { authenticateRequest, requireCsrf } from "../../middleware/authentication.js";
import { WindowLimiter } from "../../middleware/rateLimit.js";

export function workRoutes(config: Config, auth: AuthService, service: WorkService) {
  const router = Router(),
    limiter = new WindowLimiter();
  router.use(async (req, res, next) => {
    const principal = await authenticateRequest(req, config, auth);
    limiter.take(`work-read:${principal.user.id}`, 180, 60_000);
    if (!["GET", "HEAD"].includes(req.method)) {
      requireCsrf(req, principal, config);
      limiter.take(`work-write:${principal.user.id}`, 120, 15 * 60_000);
    }
    res.locals.principal = principal;
    next();
  });
  router.use(json({ limit: "256kb", strict: true }));
  router.get("/requests/:id", async (req, res) =>
    res.json(await service.detail(res.locals.principal, z.uuid().parse(req.params.id))),
  );
  router.post("/requests/:id/actions", async (req, res) =>
    res.json(await service.act(res.locals.principal, z.uuid().parse(req.params.id), req.body)),
  );
  router.get("/reviews", async (req, res) =>
    res.json(await service.reviews(res.locals.principal, req.query)),
  );
  router.get("/estimates", async (req, res) =>
    res.json(await service.estimates(res.locals.principal, req.query)),
  );
  router.get("/assignments/:id/messages", async (req, res) =>
    res.json(
      await service.messages(res.locals.principal, z.uuid().parse(req.params.id), req.query),
    ),
  );
  router.post("/assignments/:id/messages", async (req, res) =>
    res.json(
      await service.sendMessage(res.locals.principal, z.uuid().parse(req.params.id), req.body),
    ),
  );
  router.post("/uploads", async (req, res) =>
    res.json(await service.issueUpload(res.locals.principal, req.body)),
  );
  for (const action of ["complete", "discard"] as const)
    router.post(`/uploads/:id/${action}`, async (req, res) => {
      z.object({}).strict().parse(req.body);
      res.json(
        await service[action === "complete" ? "completeUpload" : "discardUpload"](
          res.locals.principal,
          z.uuid().parse(req.params.id),
        ),
      );
    });
  router.get("/reports/:reportId/attachments/:id/content", async (req, res, next) => {
    const { response, filename, mimeType } = await service.content(
      res.locals.principal,
      z.uuid().parse(req.params.reportId),
      z.uuid().parse(req.params.id),
      req.get("Range"),
    );
    res
      .status(response.status)
      .set("Content-Type", mimeType)
      .set("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(filename)}`)
      .set("Cache-Control", "private, no-store");
    for (const header of ["content-length", "content-range", "accept-ranges"]) {
      const value = response.headers.get(header);
      if (value) res.set(header, value);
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
