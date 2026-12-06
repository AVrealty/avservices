import { afterEach, describe, expect, it, vi } from "vitest";
import { createSendGridProvider } from "../src/services/email/sendgrid.provider.js";
import { createEmailService } from "../src/services/email/email.service.js";
import { createTwilioProvider, usSmsNumber } from "../src/services/sms/twilio.provider.js";
import { notificationJobs } from "../src/services/notifications/notification-jobs.js";
import { requestSmsBody } from "../src/services/notifications/request-sms.js";
import { parseEnv } from "../src/config/env.js";
import { testConfig } from "./helpers.js";

const config = () => ({
  ...testConfig(),
  EMAIL_PROVIDER: "sendgrid" as const,
  SENDGRID_API_KEY: "test-sendgrid-key",
  SMS_ENABLED: true,
  TWILIO_ACCOUNT_SID: `AC${"a".repeat(32)}`,
  TWILIO_AUTH_TOKEN: "test-twilio-token",
  TWILIO_MESSAGING_SERVICE_SID: `MG${"b".repeat(32)}`,
});

afterEach(() => vi.unstubAllGlobals());

describe("HTTPS notification providers", () => {
  it("sends SendGrid text, HTML and base64 invoice attachments to one recipient", async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 202 }));
    await createSendGridProvider(
      config(),
      request,
    )({
      to: "customer@av.test",
      subject: "Payment confirmed",
      text: "Paid",
      html: "<p>Paid</p>",
      messageId: "notification-123",
      attachments: [
        {
          filename: "invoice.pdf",
          content: Buffer.from("invoice"),
          contentType: "application/pdf",
        },
      ],
    });
    const [url, init] = request.mock.calls[0];
    expect(url).toBe("https://api.sendgrid.com/v3/mail/send");
    expect(init?.headers).toMatchObject({ Authorization: "Bearer test-sendgrid-key" });
    const body = JSON.parse(String(init?.body));
    expect(body.personalizations).toEqual([{ to: [{ email: "customer@av.test" }] }]);
    expect(body.content).toEqual([
      { type: "text/plain", value: "Paid" },
      { type: "text/html", value: "<p>Paid</p>" },
    ]);
    expect(body.attachments[0].content).toBe(Buffer.from("invoice").toString("base64"));
    expect(body.custom_args.notification_id).toBe("notification-123");
  });

  it("routes authentication emails through SendGrid while retaining escaped templates", async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 202 }));
    vi.stubGlobal("fetch", request);
    await createEmailService(config()).sendStaffCredentials(
      "staff@av.test",
      "<script>Staff</script>",
      "temporary-password",
    );
    const body = JSON.parse(String(request.mock.calls[0][1]?.body));
    expect(body.content[1].value).toContain("&lt;script&gt;");
    expect(body.content[1].value).not.toContain("<script>");
    expect(body.content[0].value).toContain("temporary-password");
  });

  it.each([401, 429, 500])(
    "rejects SendGrid %s without exposing provider response content",
    async (status) => {
      const request = vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response("secret-address-and-content", { status }));
      await expect(
        createSendGridProvider(
          config(),
          request,
        )({ to: "customer@av.test", subject: "Test", text: "Test", html: "Test" }),
      ).rejects.toThrow(`SENDGRID_HTTP_${status}`);
    },
  );

  it("sends Twilio form data through the registered Messaging Service", async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 201 }));
    await createTwilioProvider(config(), request)!.send("(202) 555-0123", "Appointment tomorrow");
    const [url, init] = request.mock.calls[0];
    expect(url).toContain(`/Accounts/${config().TWILIO_ACCOUNT_SID}/Messages.json`);
    const body = new URLSearchParams(String(init?.body));
    expect(body.get("To")).toBe("+12025550123");
    expect(body.get("MessagingServiceSid")).toBe(config().TWILIO_MESSAGING_SERVICE_SID);
    expect(body.get("Body")).toBe("Appointment tomorrow");
  });

  it("does not send SMS when disabled or the phone is not valid US", async () => {
    const request = vi.fn<typeof fetch>();
    expect(createTwilioProvider({ ...config(), SMS_ENABLED: false }, request)).toBeUndefined();
    expect(usSmsNumber("+447911123456")).toBeNull();
    await expect(createTwilioProvider(config(), request)!.send("invalid", "Test")).rejects.toThrow(
      "SMS_INVALID_US_PHONE",
    );
    expect(request).not.toHaveBeenCalled();
  });

  it("sanitizes transport errors for both providers", async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new Error("private token and request body"));
    await expect(
      createTwilioProvider(config(), request)!.send("+12025550123", "Test"),
    ).rejects.toThrow("TWILIO_CONNECTION_FAILED");
    await expect(
      createSendGridProvider(
        config(),
        request,
      )({ to: "a@av.test", subject: "Test", text: "Test", html: "Test" }),
    ).rejects.toThrow("SENDGRID_CONNECTION_FAILED");
  });

  it("validates SendGrid without requiring SMTP and rejects incomplete SMS configuration", () => {
    const input = {
      NODE_ENV: "test",
      DATABASE_URL: "postgresql://localhost/test",
      APP_URL: "http://localhost:5173",
      ALLOWED_ORIGINS: "http://localhost:5173",
      CSRF_SECRET: "a".repeat(43),
      MAIL_FROM: "AV Services <mail@av.test>",
      EMAIL_PROVIDER: "sendgrid",
      SENDGRID_API_KEY: "test-key",
    };
    expect(parseEnv(input).EMAIL_PROVIDER).toBe("sendgrid");
    expect(() => parseEnv({ ...input, SENDGRID_API_KEY: "" })).toThrow("SENDGRID_API_KEY");
    expect(() => parseEnv({ ...input, SMS_ENABLED: "true" })).toThrow("TWILIO_ACCOUNT_SID");
  });
});

describe("notification channel policy", () => {
  it("adds independent SMS jobs only for approved SMS events", () => {
    const jobs = notificationJobs([
      { requestId: "request", recipientEmail: "staff@av.test", kind: "staff_new_request" },
      { requestId: "request", recipientEmail: "customer@av.test", kind: "customer_estimate_ready" },
      {
        requestId: "request",
        recipientEmail: "customer@av.test",
        kind: "customer_payment_confirmed",
      },
    ]);
    expect(jobs.map((job) => `${job.kind}:${job.channel}`)).toEqual([
      "staff_new_request:email",
      "staff_new_request:sms",
      "customer_estimate_ready:email",
      "customer_payment_confirmed:email",
      "customer_payment_confirmed:sms",
    ]);
  });

  it("combines payment closure and thanks into one SMS with a usable dashboard link", () => {
    const body = requestSmsBody(
      {
        id: "notification",
        requestId: "request",
        reference: "AV-000001",
        recipientEmail: "customer@av.test",
        kind: "customer_payment_confirmed",
        title: "Payment confirmed - request closed",
        path: "/api/v1/payments/payment/invoice",
        facts: [
          { label: "Total paid", value: "$120.00" },
          { label: "Request status", value: "Closed" },
        ],
      },
      "https://av.test",
    );
    expect(body).toContain("Thank you for choosing AV Services!");
    expect(body).toContain("https://av.test/customer/requests/request");
    expect(body).not.toContain("/api/");
    expect(body).toContain("Reply STOP");
  });
});
