import { Router, type Request } from "express";
import type { Config } from "../../config/env.js";
import type { AuthService } from "./auth.service.js";
import type { GoogleProvider, Principal } from "./auth.types.js";
import {
  registerSchema,
  loginSchema,
  resendSchema,
  verificationSchema,
  googleStartSchema,
  resetPasswordSchema,
  changePasswordSchema,
} from "./auth.validation.js";
import { AppError } from "../../middleware/errors.js";
import { WindowLimiter } from "../../middleware/rateLimit.js";
import { equalSecret, csrfToken } from "./crypto.js";
import {
  sessionCookie,
  bindingCookie,
  cookieOptions,
  sessionResponse,
  setSession,
} from "./auth.controller.js";
import { NEUTRAL_EMAIL_MESSAGE, PASSWORD_RESET_MESSAGE } from "./auth.service.js";
import { OAuthTransactions } from "./oauth-transactions.js";
import { dashboard } from "../dashboard/dashboard.service.js";
import { logError } from "../../utils/logger.js";

export function authRoutes(config: Config, auth: AuthService, google: GoogleProvider | null) {
  const router = Router(),
    limiter = new WindowLimiter(),
    transactions = new OAuthTransactions();
  const raw = (req: Request): string | undefined =>
    typeof req.cookies?.[sessionCookie(config)] === "string"
      ? req.cookies[sessionCookie(config)]
      : undefined;
  const limit = (req: Request, category: string, count: number, window = 15 * 60_000) =>
    limiter.take(`${category}:${req.ip}`, count, window);
  const protectedPrincipal = (req: Request) => auth.authenticate(raw(req));
  const checkCsrf = (req: Request, principal: Principal) => {
    const supplied = req.get("X-CSRF-Token");
    if (!supplied || !equalSecret(supplied, csrfToken(principal.sessionId, config.CSRF_SECRET)))
      throw new AppError(403, "INVALID_CSRF", "Refresh the page and try again.");
  };
  router.post("/auth/register", async (req, res) => {
    limit(req, "register", 5, 3_600_000);
    await auth.register(registerSchema.parse(req.body));
    res.status(202).json({ message: NEUTRAL_EMAIL_MESSAGE });
  });
  router.post("/auth/resend-verification", async (req, res) => {
    limit(req, "resend", 10, 3_600_000);
    await auth.resend(resendSchema.parse(req.body).email);
    res.status(202).json({ message: NEUTRAL_EMAIL_MESSAGE });
  });
  router.post("/auth/verify-email", async (req, res) => {
    limit(req, "verify", 10);
    const input = verificationSchema.parse(req.body);
    await auth.verify(input.email, input.code);
    res.json({ message: "Email verified. You can now log in." });
  });
  router.post("/auth/login", async (req, res) => {
    limit(req, "login", 10);
    const input = loginSchema.parse(req.body);
    const session = await auth.login(input.email, input.password);
    setSession(res, config, session);
    res.json(sessionResponse(session.principal, config));
  });
  router.get("/auth/me", async (req, res) => {
    res.json(sessionResponse(await auth.restore(raw(req)), config));
  });
  router.post("/auth/forgot-password", async (req, res) => {
    limit(req, "forgot-password", 10, 3_600_000);
    await auth.forgotPassword(resendSchema.parse(req.body).email);
    res.status(202).json({ message: PASSWORD_RESET_MESSAGE });
  });
  router.post("/auth/reset-password", async (req, res) => {
    limit(req, "reset-password", 10);
    const input = resetPasswordSchema.parse(req.body);
    await auth.resetPassword(input.email, input.code, input.password);
    res.clearCookie(sessionCookie(config), cookieOptions(config));
    res.json({
      message:
        "Your password has been reset. Log in with your new password. All previous sessions have been signed out.",
    });
  });
  router.post("/auth/logout", async (req, res) => {
    limit(req, "logout", 60);
    if (raw(req)) {
      try {
        checkCsrf(req, await auth.restore(raw(req)));
      } catch (error) {
        // Expired/restricted accounts can still clear their cookie, but a live
        // session always requires CSRF, and DB errors never become fake success.
        if (
          !(error instanceof AppError) ||
          ![
            "UNAUTHENTICATED",
            "ACCOUNT_UNAVAILABLE",
            "TECHNICIAN_PROFILE_MISSING",
            "TEMPORARY_CREDENTIALS_EXPIRED",
          ].includes(error.code)
        )
          throw error;
      }
      await auth.logout(raw(req));
    }
    res.clearCookie(sessionCookie(config), cookieOptions(config));
    res.status(204).end();
  });
  router.post("/auth/change-password", async (req, res) => {
    limit(req, "change-password", 10);
    const principal = await auth.restore(raw(req));
    checkCsrf(req, principal);
    const input = changePasswordSchema.parse(req.body);
    await auth.changePassword(principal, input.currentPassword, input.newPassword);
    res.clearCookie(sessionCookie(config), cookieOptions(config));
    res.json({ message: "Your password has been changed. Log in with your new password." });
  });
  router.post("/auth/google/start", (req, res) => {
    limit(req, "google", 10);
    if (!google)
      throw new AppError(
        503,
        "GOOGLE_NOT_CONFIGURED",
        "Google sign-in is not configured yet. Use email sign-in.",
      );
    const intent = googleStartSchema.parse(req.body),
      tx = transactions.start(intent);
    res.cookie(bindingCookie(config), tx.binding, { ...cookieOptions(config), maxAge: 600_000 });
    res.json({ url: google.authorizationUrl(tx.state, tx.nonce, tx.challenge) });
  });
  router.get("/auth/google/callback", async (req, res) => {
    // Callback is a top-level GET from Google, protected by state + browser binding,
    // not Origin. Never echo provider codes/tokens/errors in the redirect.
    const completion = new URL("/auth/google/complete", config.APP_URL);
    try {
      limit(req, "google-callback", 20);
      if (!google || typeof req.query.state !== "string")
        throw new AppError(400, "INVALID_OAUTH_STATE", "Restart Google sign-in.");
      const binding = req.cookies?.[bindingCookie(config)];
      const tx = transactions.consume(
        req.query.state,
        typeof binding === "string" ? binding : undefined,
      );
      if (req.query.error) {
        completion.searchParams.set("outcome", "cancelled");
      } else {
        if (typeof req.query.code !== "string" || req.query.code.length > 4096)
          throw new AppError(400, "INVALID_OAUTH_CALLBACK", "Restart Google sign-in.");
        let identity;
        try {
          identity = await google.exchange(req.query.code, tx.verifier, tx.nonce);
        } catch (error) {
          const failure = new AppError(
            400,
            "GOOGLE_PROVIDER_ERROR",
            "Google sign-in could not be completed.",
          );
          failure.cause = error;
          throw failure;
        }
        const result = await auth.google(identity, tx.intent);
        setSession(res, config, result);
        completion.searchParams.set("outcome", "success");
      }
    } catch (error) {
      logError("Google sign-in failed", error, {
        environment: config.NODE_ENV,
        requestId: res.get("X-Request-ID"),
      });
      const allowed = [
        "ACCOUNT_UNAVAILABLE",
        "GOOGLE_REGISTRATION_REQUIRED",
        "GOOGLE_ACCOUNT_CONFLICT",
        "GOOGLE_PASSWORD_LOGIN_REQUIRED",
        "GOOGLE_EMAIL_MISMATCH",
        "INVALID_OAUTH_STATE",
        "INVALID_OAUTH_CALLBACK",
        "GOOGLE_PROVIDER_ERROR",
        "RATE_LIMITED",
      ];
      completion.searchParams.set(
        "outcome",
        error instanceof AppError && allowed.includes(error.code)
          ? error.code.toLowerCase()
          : "failed",
      );
    }
    res.clearCookie(bindingCookie(config), cookieOptions(config));
    res.redirect(303, completion.href);
  });
  for (const role of ["customer", "technician", "staff", "admin"] as const)
    router.get(`/${role}/dashboard`, async (req, res) => {
      res.json(dashboard(await protectedPrincipal(req), role));
    });
  return router;
}
