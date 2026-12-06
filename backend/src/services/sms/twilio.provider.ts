import { parsePhoneNumberFromString } from "libphonenumber-js";
import type { Config } from "../../config/env.js";

export interface SmsSender {
  send(to: string, body: string): Promise<void>;
}

export function usSmsNumber(value: string) {
  const phone = parsePhoneNumberFromString(value, "US");
  return phone?.isValid() && phone.country === "US" ? phone.number : null;
}

export function createTwilioProvider(config: Config, request = fetch): SmsSender | undefined {
  if (!config.SMS_ENABLED) return undefined;
  return {
    async send(to, body) {
      const number = usSmsNumber(to);
      if (!number) throw new Error("SMS_INVALID_US_PHONE");
      let response: Response;
      try {
        response = await request(
          `https://api.twilio.com/2010-04-01/Accounts/${config.TWILIO_ACCOUNT_SID}/Messages.json`,
          {
            method: "POST",
            headers: {
              Authorization: `Basic ${Buffer.from(`${config.TWILIO_ACCOUNT_SID}:${config.TWILIO_AUTH_TOKEN}`).toString("base64")}`,
              "Content-Type": "application/x-www-form-urlencoded",
            },
            signal: AbortSignal.timeout(15_000),
            body: new URLSearchParams({
              To: number,
              MessagingServiceSid: config.TWILIO_MESSAGING_SERVICE_SID!,
              Body: body,
            }).toString(),
          },
        );
      } catch {
        throw new Error("TWILIO_CONNECTION_FAILED");
      }
      if (response.status !== 201) throw new Error(`TWILIO_HTTP_${response.status}`);
    },
  };
}
