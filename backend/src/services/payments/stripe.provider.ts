import Stripe from "stripe";
import type { Config } from "../../config/env.js";
import { AppError } from "../../middleware/errors.js";

export type PaymentSession = Pick<
  Stripe.Checkout.Session,
  "id" | "url" | "status" | "payment_status" | "amount_total" | "currency" | "metadata" | "livemode"
>;
export interface PaymentProvider {
  create(input: {
    id: string;
    requestId: string;
    amountCents: number;
    currency: string;
  }): Promise<PaymentSession>;
  retrieve(id: string): Promise<PaymentSession>;
  expire(id: string): Promise<PaymentSession>;
  verify(body: Buffer, signature: string): { type: string; session: PaymentSession; live: boolean };
}

export function createStripeProvider(config: Config): PaymentProvider | null {
  if (!config.STRIPE_SECRET_KEY || !config.STRIPE_WEBHOOK_SECRET) return null;
  const stripe = new Stripe(config.STRIPE_SECRET_KEY, { timeout: 10000, maxNetworkRetries: 1 });
  return {
    create: (input) =>
      stripe.checkout.sessions.create(
        {
          mode: "payment",
          allowed_payment_method_types: ["card"],
          client_reference_id: input.requestId,
          metadata: { paymentId: input.id, requestId: input.requestId },
          line_items: [
            {
              quantity: 1,
              price_data: {
                currency: input.currency.toLowerCase(),
                unit_amount: input.amountCents,
                product_data: { name: "Completed service payment" },
              },
            },
          ],
          success_url: `${config.APP_URL}/customer/requests/${input.requestId}?payment=returned`,
          cancel_url: `${config.APP_URL}/customer/requests/${input.requestId}?payment=cancelled`,
        },
        { idempotencyKey: `service-payment:${input.id}` },
      ),
    retrieve: (id) => stripe.checkout.sessions.retrieve(id),
    expire: (id) => stripe.checkout.sessions.expire(id),
    verify(body, signature) {
      try {
        const event = stripe.webhooks.constructEvent(
          body,
          signature,
          config.STRIPE_WEBHOOK_SECRET!,
        );
        if (event.livemode !== config.STRIPE_SECRET_KEY!.startsWith("sk_live_"))
          throw new Error("Mode mismatch");
        return {
          type: event.type,
          session: event.data.object as Stripe.Checkout.Session,
          live: event.livemode,
        };
      } catch {
        throw new AppError(400, "INVALID_SIGNATURE", "Invalid Stripe webhook signature.");
      }
    },
  };
}
