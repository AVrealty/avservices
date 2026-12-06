import nodemailer from "nodemailer";
import { createSendGridProvider } from "./sendgrid.provider.js";
import type { Config } from "../../config/env.js";
import type { EmailService } from "../../modules/auth/auth.types.js";
import type { RequestMailer } from "../notifications/outbox.types.js";
import type { AccountMailer } from "../../modules/users/account-security.types.js";
import { emailTemplate, type EmailContent } from "./email.template.js";

export function createEmailService(config: Config): EmailService & RequestMailer & AccountMailer {
  const sendGrid = config.EMAIL_PROVIDER === "sendgrid" ? createSendGridProvider(config) : null;
  const transport = sendGrid
    ? null
    : nodemailer.createTransport({
        host: config.SMTP_HOST,
        port: config.SMTP_PORT,
        secure: config.SMTP_SECURE,
        requireTLS: config.SMTP_REQUIRE_TLS,
        auth: { user: config.SMTP_USER, pass: config.SMTP_PASS },
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
        disableFileAccess: true,
        disableUrlAccess: true,
      });
  const url = (path: string) => new URL(path, config.APP_URL).href;
  async function send(
    to: string,
    content: EmailContent,
    options: {
      messageId?: string;
      attachments?: Array<{ filename: string; content: Buffer; contentType: string }>;
    } = {},
  ) {
    const message = {
      from: config.MAIL_FROM,
      to,
      subject: content.title,
      ...emailTemplate(content),
      ...options,
    };
    if (sendGrid) {
      await sendGrid(message);
      return;
    }
    const result = await transport!.sendMail(message);
    if (!result.accepted?.length) throw new Error("SMTP did not accept email");
  }
  return {
    async sendAccountCode(email, code, destination) {
      await send(email, {
        title: destination === "current" ? "Authorize your email change" : "Verify your new email",
        description:
          "Enter this code in Account settings. Your account email stays unchanged until both addresses are verified.",
        code,
        footer:
          "This code expires in 10 minutes and can be used once. If you did not request this change, do not share this code.",
      });
    },
    async sendAccountEmailChanged(email) {
      await send(email, {
        title: "Your account email was changed",
        description:
          "Your AV Services email was changed after verification. Your other sessions have been signed out.",
        footer: "If you did not make this change, contact AV Services immediately.",
      });
    },
    async sendRequestNotification(message) {
      const staff = message.kind.startsWith("staff_");
      const technician = message.kind.startsWith("technician_");
      const appointment = message.kind.includes("appointment");
      const ended = message.kind === "technician_assignment_ended";
      const path =
        message.path ??
        (technician
          ? `/technician/jobs${ended ? "" : `/${message.requestId}`}`
          : `/${staff ? "staff" : "customer"}/requests/${message.requestId}`);
      const title =
        message.title ??
        (appointment
          ? "Your appointment has been updated"
          : technician
            ? ended
              ? "Your assignment has ended"
              : "Your service assignment has been updated"
            : staff
              ? "New service request"
              : "We received your service request");
      await send(
        message.recipientEmail,
        {
          title: `${title} - ${message.reference}`,
          description:
            message.description ??
            (staff
              ? "A new service request is ready for your review."
              : technician
                ? "Review the latest assignment details in your technician dashboard."
                : appointment
                  ? "Check your updated visit details before your appointment."
                  : "Thank you for choosing AV Services. Our team will review your request and keep you updated."),
          facts: [{ label: "Service request", value: message.reference }, ...(message.facts ?? [])],
          actionLabel:
            message.actionLabel ?? (technician ? "View assigned services" : "View service request"),
          url: url(path),
        },
        {
          messageId: `<request-${message.id}@${new URL(config.APP_URL).hostname}>`,
          attachments: message.attachments,
        },
      );
    },
    async sendStaffCredentials(email, fullName, password) {
      await send(email, {
        title: "Your AV Services staff account",
        description: `Hello ${fullName},\nAn admin created your staff account. Sign in with the temporary password below, then choose your own password.`,
        code: password,
        facts: [
          { label: "Sign-in email", value: email },
          { label: "Expires in", value: "24 hours" },
        ],
        actionLabel: "Sign in to your account",
        url: url("/login"),
        footer:
          "This temporary password expires in 24 hours. Choose a different password of at least 12 characters before accessing your dashboard. If you did not expect this account, contact the AV Services office.",
      });
    },
    async sendPasswordReset(email, code) {
      await send(email, {
        title: "Reset your AV Services password",
        description: "Enter this code with your account email and a new password to regain access.",
        code,
        actionLabel: "Reset password",
        url: url("/reset-password"),
        footer:
          "This code expires in 10 minutes and can be used once. If you did not request a reset, ignore this email.",
      });
    },
    async sendVerification(email, code) {
      await send(email, {
        title: "Welcome to AV Services",
        description:
          "Verify your email to get started. Enter this code with the email address you registered.",
        code,
        actionLabel: "Verify email",
        url: url("/verify-email"),
        footer:
          "This verification code expires in 10 minutes and can be used once. If you did not request this account, ignore this email.",
      });
    },
  };
}
