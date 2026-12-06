import express, { type ErrorRequestHandler } from "express";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { randomUUID } from "node:crypto";
import { ZodError } from "zod";
import type { Config } from "./config/env.js";
import type { AuthService } from "./modules/auth/auth.service.js";
import type { GoogleProvider } from "./modules/auth/auth.types.js";
import { authRoutes } from "./modules/auth/auth.routes.js";
import { AppError } from "./middleware/errors.js";
import { logError } from "./utils/logger.js";
import { staffRoutes } from "./modules/admin/staff.routes.js";
import type { StaffService } from "./modules/admin/staff.service.js";
import type { ProfileService } from "./modules/users/profile.service.js";
import { profileRoutes } from "./modules/users/profile.routes.js";
import { accountSecurityRoutes } from "./modules/users/account-security.routes.js";
import type { AccountSecurityService } from "./modules/users/account-security.service.js";
import type { AccountsService } from "./modules/admin/accounts.service.js";
import { accountsRoutes } from "./modules/admin/accounts.routes.js";
import type { RequestsService } from "./modules/requests/requests.service.js";
import { requestsRoutes } from "./modules/requests/requests.routes.js";
import type { AssignmentsService } from "./modules/assignments/assignments.service.js";
import { assignmentsRoutes } from "./modules/assignments/assignments.routes.js";
import type { WorkService } from "./modules/work/work.service.js";
import { workRoutes } from "./modules/work/work.routes.js";
import { notificationsRoutes } from "./modules/notifications/notifications.routes.js";
import { customerRoutes } from "./modules/customer/customer.routes.js";
import type { CustomerService } from "./modules/customer/customer.service.js";
import type { PaymentsService } from "./modules/payments/payments.service.js";
import { paymentRoutes } from "./modules/payments/payments.routes.js";
import type { createNotificationsRepository } from "./modules/notifications/notifications.repository.js";

export function createApp(
  config: Config,
  auth: AuthService,
  google: GoogleProvider | null,
  staff?: StaffService,
  features: {
    profiles?: ProfileService;
    accountSecurity?: AccountSecurityService;
    accounts?: AccountsService;
    requests?: RequestsService;
    assignments?: AssignmentsService;
    work?: WorkService;
    notifications?: ReturnType<typeof createNotificationsRepository>;
    customer?: CustomerService;
    payments?: PaymentsService;
    sendNotifications?: () => void;
  } = {},
) {
  const app = express();
  app.disable("x-powered-by"); // Proxy headers are intentionally not trusted by default.
  app.use(helmet());
  app.use((req, res, next) => {
    if (features.sendNotifications && !["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      res.once("finish", () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          features.sendNotifications?.();
        }
      });
    }
    next();
  });
  app.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    res.set("X-Request-ID", randomUUID());
    next();
  });
  // Only this exact server-to-server route bypasses browser Origin/CSRF rules.
  // Stripe verifies the signature against the original, unparsed bytes.
  if (features.payments)
    app.post(
      "/api/v1/payments/stripe/webhook",
      express.raw({ type: "application/json", limit: "256kb" }),
      async (req, res) => {
        if (!Buffer.isBuffer(req.body))
          throw new AppError(400, "INVALID_WEBHOOK", "A raw JSON webhook is required.");
        await features.payments!.webhook(req.body, req.get("Stripe-Signature") ?? "");
        res.json({ received: true });
      },
    );
  app.use("/api", (req, res, next) => {
    const origin = req.get("Origin");
    if (origin && !config.origins.includes(origin))
      return next(new AppError(403, "ORIGIN_FORBIDDEN", "Request origin is not allowed."));
    if (origin) {
      res.set("Access-Control-Allow-Origin", origin);
      res.set("Access-Control-Allow-Credentials", "true");
      res.vary("Origin");
    }
    if (req.method === "OPTIONS") {
      if (!origin)
        return next(new AppError(403, "ORIGIN_FORBIDDEN", "Request origin is required."));
      res.set("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
      res.set("Access-Control-Allow-Headers", "Content-Type,X-CSRF-Token");
      res.status(204).end();
      return;
    }
    if (!["GET", "HEAD"].includes(req.method)) {
      if (!origin)
        return next(new AppError(403, "ORIGIN_FORBIDDEN", "Request origin is required."));
      const avatarUpload =
        req.method === "POST" &&
        req.path === "/v1/profile/avatar" &&
        Boolean(req.is(["image/jpeg", "image/png", "image/webp"]));
      if (!req.is("application/json") && !avatarUpload)
        return next(new AppError(415, "JSON_REQUIRED", "Send an application/json request."));
    }
    next();
  });
  app.use(cookieParser());
  if (features.payments)
    app.use("/api/v1/payments", paymentRoutes(config, auth, features.payments));
  if (features.customer) app.use("/api/v1", customerRoutes(config, auth, features.customer));
  if (features.work) app.use("/api/v1/service-work", workRoutes(config, auth, features.work));
  if (features.requests) app.use("/api/v1", requestsRoutes(config, auth, features.requests));
  if (features.assignments)
    app.use("/api/v1", assignmentsRoutes(config, auth, features.assignments));
  app.use(express.json({ limit: "16kb", strict: true }));
  if (features.notifications)
    app.use("/api/v1", notificationsRoutes(config, auth, features.notifications));
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });
  app.use("/api/v1", authRoutes(config, auth, google));
  if (staff) app.use("/api/v1", staffRoutes(config, auth, staff));
  if (features.profiles) app.use("/api/v1", profileRoutes(config, auth, features.profiles));
  if (features.profiles && features.accountSecurity)
    app.use(
      "/api/v1",
      accountSecurityRoutes(config, auth, features.profiles, features.accountSecurity),
    );
  if (features.accounts) app.use("/api/v1", accountsRoutes(config, auth, features.accounts));
  app.use((_req, _res, next) => next(new AppError(404, "NOT_FOUND", "Endpoint not found.")));
  const errors: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
    const signedOutSessionCheck =
      _req.method === "GET" &&
      _req.path === "/api/v1/auth/me" &&
      error instanceof AppError &&
      error.status === 401 &&
      error.code === "UNAUTHENTICATED";
    if (config.NODE_ENV === "development" && !signedOutSessionCheck) {
      logError("API request failed", error, {
        environment: config.NODE_ENV,
        requestId: res.get("X-Request-ID"),
        method: _req.method,
        path: _req.path,
      });
    }
    if (error instanceof ZodError) {
      const messages: Record<string, string> = {
        fullName: "Enter your full name using 1–150 characters.",
        email: "Enter a valid email address.",
        password: "Check your password. New passwords must contain 12–128 characters.",
        newPassword: "Choose a new password containing 12–128 characters.",
        currentPassword: "Enter your current password.",
        phone: "Enter a valid phone number with its country code.",
        secondaryPhone: "Enter a valid secondary phone number with its country code.",
        currentCode: "Enter the 8-character code sent to your current email.",
        newCode: "Enter the 8-character code sent to your new email.",
        role: "Choose Customer or Technician as your account type.",
        code: "Enter the 8-character verification code from your email.",
        intent: "Choose a valid sign-in or registration action.",
        categoryIds: "Choose one or more service types, without repeating a selection.",
        description: "Describe what needs attention using 1–2,000 characters.",
        attachments: "Review your attachments and their selected tasks.",
        streetAddress: "Enter your street address and unit details.",
        city: "Enter the service city.",
        postalCode: "Enter a five-digit ZIP code or ZIP+4.",
        location: "Choose a valid property location on the map.",
        priority: "Choose Low, Normal, or High priority.",
        requestItemIds: "Choose the services you want to update.",
        services: "Choose an inspection option for each selected service.",
        customerSummary: "Write a completion summary using 1–2,000 characters.",
        sharedAttachmentIds: "Choose photos or videos from this completion report to share.",
        partIds: "Choose parts from the current approved estimate.",
        note: "Enter details using up to 2,000 characters.",
        technicianId: "Choose an eligible technician.",
        inspectionDate: "Choose a valid visit date.",
        from: "Choose a valid schedule date range.",
        to: "Choose a date range of up to 93 days.",
        sizeBytes: "Images may be up to 20 MB and videos up to 200 MB.",
        filename: "Choose a supported file with a matching filename and type.",
      };
      const field = error.issues[0]?.path[0];
      const message =
        typeof field === "string" && Object.hasOwn(messages, field)
          ? messages[field]
          : "Check the submitted fields and try again.";
      res.status(400).json({
        error: { code: "VALIDATION_ERROR", message },
      });
      return;
    }
    if (error instanceof AppError) {
      if (error.retryAfter) res.set("Retry-After", String(error.retryAfter));
      res.status(error.status).json({ error: { code: error.code, message: error.message } });
      return;
    }
    if (error && typeof error === "object" && "type" in error) {
      if (error.type === "entity.too.large") {
        res
          .status(413)
          .json({ error: { code: "BODY_TOO_LARGE", message: "Request is too large." } });
        return;
      }
      if (error.type === "entity.parse.failed") {
        res.status(400).json({ error: { code: "INVALID_JSON", message: "Invalid JSON request." } });
        return;
      }
    }
    if (config.NODE_ENV !== "development") {
      logError("API request failed", error, {
        environment: config.NODE_ENV,
        requestId: res.get("X-Request-ID"),
      });
    }
    res.status(503).json({
      error: {
        code: "SERVICE_UNAVAILABLE",
        message: "The service is temporarily unavailable. Please try again.",
        requestId: res.get("X-Request-ID"),
      },
    });
  };
  app.use(errors);
  return app;
}
