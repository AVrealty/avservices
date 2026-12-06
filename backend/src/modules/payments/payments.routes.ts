import { Router, json } from "express";
import { z } from "zod";
import type { Config } from "../../config/env.js";
import type { AuthService } from "../auth/auth.service.js";
import type { PaymentsService } from "./payments.service.js";
import { authenticateRequest, requireCsrf } from "../../middleware/authentication.js";
import { WindowLimiter } from "../../middleware/rateLimit.js";
import { paymentInvoice } from "./payments.invoice.js";
import { paymentInvoicePdf } from "./payments.invoice-pdf.js";

export function paymentRoutes(config: Config, auth: AuthService, service: PaymentsService) {
  const router = Router(),
    limiter = new WindowLimiter();
  router.use(async (req, res, next) => {
    const principal = await authenticateRequest(req, config, auth);
    limiter.take(`payments:${principal.user.id}`, 120, 60000);
    if (req.method === "POST") {
      requireCsrf(req, principal, config);
      limiter.take(`payment-write:${principal.user.id}`, 30, 15 * 60000);
    }
    res.locals.principal = principal;
    next();
  });
  router.use(json({ limit: "8kb", strict: true }));
  router.get("/history", async (req, res) => {
    const page = z.coerce.number().int().min(1).max(10000).default(1).parse(req.query.page);
    res.json(await service.history(res.locals.principal, page));
  });
  router.get("/:id/invoice", async (req, res) => {
    const invoice = await service.invoice(res.locals.principal, z.uuid().parse(req.params.id));
    if (req.query.download === "1") {
      const pdf = await paymentInvoicePdf(invoice);
      res
        .set("Cache-Control", "private, no-store")
        .attachment(`invoice-${invoice.reference}.pdf`)
        .type("application/pdf")
        .send(pdf);
      return;
    }
    res.set("Cache-Control", "private, no-store").type("html").send(paymentInvoice(invoice));
  });
  router.get("/requests/:id/payment", async (req, res) =>
    res.json(await service.detail(res.locals.principal, z.uuid().parse(req.params.id))),
  );
  router.post("/requests/:id/payment/checkout", async (req, res) =>
    res.json(await service.checkout(res.locals.principal, z.uuid().parse(req.params.id), req.body)),
  );
  router.post("/requests/:id/payment/cash", async (req, res) =>
    res.json(await service.cash(res.locals.principal, z.uuid().parse(req.params.id), req.body)),
  );
  return router;
}
