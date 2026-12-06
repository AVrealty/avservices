import { and, eq } from "drizzle-orm";
import type { Config } from "../../config/env.js";
import type { Database } from "../../db/index.js";
import { users, serviceRequests } from "../../db/schema/index.js";
import { createTwilioProvider } from "../sms/twilio.provider.js";
import type { RequestMailer, RequestMail } from "./outbox.types.js";

export function requestSmsBody(message: RequestMail, appUrl: string) {
  const role = message.kind.startsWith("staff_")
    ? "staff"
    : message.kind.startsWith("technician_")
      ? "technician"
      : "customer";
  const defaultPath =
    role === "technician"
      ? `/technician/jobs/${message.requestId}`
      : `/${role}/requests/${message.requestId}`;
  const path = message.path?.startsWith("/api/") ? defaultPath : (message.path ?? defaultPath);
  const thanks =
    message.kind === "customer_request_closed" ||
    message.facts?.some((fact) => fact.label === "Request status" && fact.value === "Closed");
  return [
    `AV Services ${message.reference}: ${message.title ?? "Service request update"}.`,
    ...(message.facts ?? []).map((fact) => {
      const value =
        fact.label === "Services" && fact.value.length > 180
          ? `${fact.value.slice(0, 177)}...`
          : fact.value;
      return `${fact.label}: ${value}.`;
    }),
    ...(thanks ? ["Thank you for choosing AV Services!"] : []),
    new URL(path, appUrl).href,
    "Reply STOP to opt out.",
  ].join(" ");
}

export function createRequestSms(db: Database, config: Config): RequestMailer | undefined {
  const provider = createTwilioProvider(config);
  if (!provider) return undefined;
  return {
    async sendRequestNotification(message) {
      const [recipient] = await db
        .select()
        .from(users)
        .where(and(eq(users.email, message.recipientEmail), eq(users.accountStatus, "active")));
      if (!recipient) throw new Error("SMS_RECIPIENT_UNAVAILABLE");
      const role = message.kind.split("_")[0];
      if (recipient.role !== role) throw new Error("SMS_RECIPIENT_UNAVAILABLE");
      if (role === "customer") {
        const [request] = await db
          .select({ customerId: serviceRequests.customerId })
          .from(serviceRequests)
          .where(eq(serviceRequests.id, message.requestId));
        if (request?.customerId !== recipient.id) throw new Error("SMS_RECIPIENT_UNAVAILABLE");
      }
      if (!recipient.phone) throw new Error("SMS_PHONE_MISSING");
      await provider.send(recipient.phone, requestSmsBody(message, config.APP_URL));
    },
  };
}
