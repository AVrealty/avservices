import { Router, raw } from "express";
import { z } from "zod";
import type { Config } from "../../config/env.js";
import type { AuthService } from "../auth/auth.service.js";
import type { ProfileService } from "./profile.service.js";
import { registerSchema } from "../auth/auth.validation.js";
import { WindowLimiter } from "../../middleware/rateLimit.js";
import { authenticateRequest, requireCsrf } from "../../middleware/authentication.js";
import { MAX_AVATAR_BYTES } from "../../services/media/media.types.js";

const profileSchema = z
  .object({
    fullName: registerSchema.shape.fullName,
    phone: registerSchema.shape.phone.unwrap().nullable(),
    secondaryPhone: registerSchema.shape.phone.unwrap().nullable().optional(),
  })
  .strict();
export function profileRoutes(config: Config, auth: AuthService, profiles: ProfileService) {
  const router = Router(),
    limiter = new WindowLimiter();
  router.use("/profile", async (req, res, next) => {
    const principal = await authenticateRequest(req, config, auth);
    if (req.method !== "GET") {
      requireCsrf(req, principal, config);
      limiter.take(`profile:${principal.user.id}`, 30, 15 * 60_000);
      if (req.path === "/avatar") {
        limiter.take(`avatar:${principal.user.id}`, 10, 3_600_000);
        limiter.take(`avatar-ip:${req.ip}`, 30, 3_600_000);
      }
    }
    res.locals.principal = principal;
    next();
  });
  router.get("/profile", async (_req, res) =>
    res.json({ user: await profiles.get(res.locals.principal) }),
  );
  router.post("/profile", async (req, res) =>
    res.json({
      user: await profiles.update(res.locals.principal, profileSchema.parse(req.body)),
      message: "Your profile has been updated.",
    }),
  );
  router.post(
    "/profile/avatar",
    raw({ type: ["image/jpeg", "image/png", "image/webp"], limit: MAX_AVATAR_BYTES }),
    async (req, res) =>
      res.json({
        user: await profiles.upload(
          res.locals.principal,
          req.body,
          req.get("Content-Type")?.split(";")[0].trim().toLowerCase() ?? "",
        ),
        message: "Your profile picture has been updated.",
      }),
  );
  router.post("/profile/avatar/remove", async (req, res) => {
    z.object({}).strict().parse(req.body);
    res.json({
      user: await profiles.remove(res.locals.principal),
      message: "Your profile picture has been removed.",
    });
  });
  return router;
}
