import { parsePhoneNumberFromString } from "libphonenumber-js/max";
import { z } from "zod";

export const phoneNumber = z
  .string()
  .trim()
  .max(50)
  .transform((value, context) => {
    const parsed = /^\+[\d\s().-]+$/.test(value)
      ? parsePhoneNumberFromString(value, { extract: false })
      : undefined;
    if (!parsed || parsed.ext || !parsed.isValid()) {
      context.addIssue({ code: "custom", message: "Enter a valid international phone number." });
      return z.NEVER;
    }
    return String(parsed.number);
  });
