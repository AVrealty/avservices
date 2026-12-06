import { AsYouType, parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/max";

export type PhoneDraft = { country: CountryCode; number: string };
export const phoneError = "Enter a valid phone number.";

export function internationalPhone(number: string, country: CountryCode) {
  if (!number.trim() || !/^[+\d\s().-]+$/.test(number.trim())) return undefined;
  const parsed = parsePhoneNumberFromString(number, { defaultCountry: country, extract: false });
  return parsed?.isValid() && !parsed.ext ? String(parsed.number) : undefined;
}

export function readPhoneDraft(value: string | null | undefined): PhoneDraft {
  if (!value) return { country: "US", number: "" };
  const parsed = parsePhoneNumberFromString(value, { extract: false });
  if (parsed?.country) return { country: parsed.country, number: parsed.formatNational() };
  // Preserve older/unrecognized values so loading an editor never silently clears a phone.
  return { country: "US", number: value };
}

export function formatPhoneDraft(value: string, country: CountryCode): PhoneDraft {
  if (!value.trim()) return { country, number: "" };
  if (!/^[+\d\s().-]+$/.test(value.trim())) return { country, number: value };
  const formatter = new AsYouType(country);
  const formatted = formatter.input(value);
  if (value.trim().startsWith("+")) {
    const detected = formatter.getCountry();
    const parsed = formatter.getNumber();
    if (detected && parsed) return { country: detected, number: parsed.formatNational() };
    return { country, number: formatted || value };
  }
  return { country, number: formatted || value };
}
