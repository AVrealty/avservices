import type { Config } from "../../config/env.js";

export type OutgoingEmail = {
  to: string;
  subject: string;
  text: string;
  html: string;
  messageId?: string;
  attachments?: Array<{ filename: string; content: Buffer; contentType: string }>;
};

export function createSendGridProvider(config: Config, request = fetch) {
  const match = /^(.*?)\s*<([^<>]+)>$/.exec(config.MAIL_FROM);
  const from = match
    ? { name: match[1].trim(), email: match[2].trim() }
    : { email: config.MAIL_FROM.trim() };
  return async (message: OutgoingEmail) => {
    let response: Response;
    try {
      response = await request("https://api.sendgrid.com/v3/mail/send", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.SENDGRID_API_KEY}`,
          "Content-Type": "application/json",
        },
        signal: AbortSignal.timeout(15_000),
        body: JSON.stringify({
          personalizations: [{ to: [{ email: message.to }] }],
          from,
          subject: message.subject,
          content: [
            { type: "text/plain", value: message.text },
            { type: "text/html", value: message.html },
          ],
          custom_args: message.messageId ? { notification_id: message.messageId } : undefined,
          attachments: message.attachments?.map((attachment) => ({
            filename: attachment.filename,
            content: attachment.content.toString("base64"),
            type: attachment.contentType,
            disposition: "attachment",
          })),
          tracking_settings: {
            click_tracking: { enable: false, enable_text: false },
            open_tracking: { enable: false },
          },
        }),
      });
    } catch {
      throw new Error("SENDGRID_CONNECTION_FAILED");
    }
    // Provider bodies may contain addresses, message content or credentials.
    if (response.status !== 202) {
      throw new Error(`SENDGRID_HTTP_${response.status}`);
    }
  };
}
