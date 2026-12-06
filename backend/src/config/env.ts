import { z } from "zod";

const boolean = z.enum(["true", "false"]).transform((v) => v === "true");
const value = z
  .string()
  .min(1)
  .refine(
    (v) => !/REPLACE_|example\.(com|neon\.tech)/i.test(v),
    "Replace configuration placeholders",
  );
const optionalValue = z.preprocess(
  (v) => (v === "" || v === undefined ? undefined : v),
  value.optional(),
);
const url = z.url();

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: value.refine((v) => /^postgres(ql)?:\/\//.test(v), "PostgreSQL URL required"),
  APP_URL: url,
  ALLOWED_ORIGINS: z.string().min(1),
  EMAIL_PROVIDER: z.enum(["smtp", "sendgrid"]).default("smtp"),
  SENDGRID_API_KEY: optionalValue,
  SMS_ENABLED: boolean.default(false),
  TWILIO_ACCOUNT_SID: optionalValue,
  TWILIO_AUTH_TOKEN: optionalValue,
  TWILIO_MESSAGING_SERVICE_SID: optionalValue,
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_SECURE: boolean.default(false),
  SMTP_REQUIRE_TLS: boolean.default(true),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  MAIL_FROM: value,
  CSRF_SECRET: value.min(43),
  GOOGLE_CLIENT_ID: optionalValue,
  GOOGLE_CLIENT_SECRET: optionalValue,
  GOOGLE_REDIRECT_URI: z.preprocess((v) => (v === "" ? undefined : v), url.optional()),
  CLOUDINARY_CLOUD_NAME: optionalValue,
  CLOUDINARY_API_KEY: optionalValue,
  CLOUDINARY_API_SECRET: optionalValue,
  CLOUDINARY_REQUEST_IMAGE_PRESET: optionalValue,
  CLOUDINARY_REQUEST_VIDEO_PRESET: optionalValue,
  STRIPE_SECRET_KEY: optionalValue,
  STRIPE_WEBHOOK_SECRET: optionalValue,
  REQUEST_NOTIFY_EMAILS: z
    .string()
    .default("")
    .transform((value) =>
      value
        .split(",")
        .map((email) => email.trim().toLowerCase())
        .filter(Boolean),
    )
    .pipe(z.array(z.email()).max(10))
    .transform((emails) => [...new Set(emails)]),
});

export class ConfigurationError extends Error {}

export function parseEnv(input: NodeJS.ProcessEnv) {
  try {
    return validateEnv(input);
  } catch (error) {
    // Validation messages below contain only field names and static instructions.
    throw new ConfigurationError(
      error instanceof Error ? error.message : "Invalid environment configuration",
    );
  }
}

function validateEnv(input: NodeJS.ProcessEnv) {
  const result = schema.safeParse(input);
  // Error output names fields only; Zod errors can contain sensitive input.
  if (!result.success)
    throw new Error(
      `Invalid environment fields: ${[...new Set(result.error.issues.map((i) => i.path.join(".")))].join(", ")}`,
    );
  const e = result.data;
  if (e.EMAIL_PROVIDER === "sendgrid" && !e.SENDGRID_API_KEY) {
    throw new Error("SENDGRID_API_KEY is required for SendGrid");
  }
  if (
    e.EMAIL_PROVIDER === "smtp" &&
    ![e.SMTP_HOST, e.SMTP_USER, e.SMTP_PASS].every((entry) => value.safeParse(entry).success)
  ) {
    throw new Error("Configure SMTP_HOST, SMTP_USER and SMTP_PASS for SMTP");
  }
  if (
    e.SMS_ENABLED &&
    (!/^AC[0-9a-f]{32}$/i.test(e.TWILIO_ACCOUNT_SID ?? "") ||
      !e.TWILIO_AUTH_TOKEN ||
      !/^MG[0-9a-f]{32}$/i.test(e.TWILIO_MESSAGING_SERVICE_SID ?? ""))
  ) {
    throw new Error(
      "SMS_ENABLED requires TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_MESSAGING_SERVICE_SID",
    );
  }
  if (Boolean(e.STRIPE_SECRET_KEY) !== Boolean(e.STRIPE_WEBHOOK_SECRET))
    throw new Error(
      "Configure both STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET or leave both empty",
    );
  if (e.STRIPE_SECRET_KEY && !/^sk_(test|live)_/.test(e.STRIPE_SECRET_KEY))
    throw new Error("Invalid STRIPE_SECRET_KEY");
  if (e.STRIPE_WEBHOOK_SECRET && !e.STRIPE_WEBHOOK_SECRET.startsWith("whsec_"))
    throw new Error("Invalid STRIPE_WEBHOOK_SECRET");
  const origins = e.ALLOWED_ORIGINS.split(",").map((v) => v.trim());
  const urls = [e.APP_URL, ...origins];
  if (
    urls.some((v) => {
      try {
        return new URL(v).origin !== v;
      } catch {
        return true;
      }
    })
  )
    throw new Error(
      "APP_URL and ALLOWED_ORIGINS must be exact HTTP(S) origins without trailing slashes",
    );
  if (urls.some((v) => !/^https?:\/\//.test(v)) || !origins.includes(e.APP_URL))
    throw new Error("APP_URL must be an allowed HTTP(S) origin");
  const google = [e.GOOGLE_CLIENT_ID, e.GOOGLE_CLIENT_SECRET, e.GOOGLE_REDIRECT_URI];
  if (google.some(Boolean) && !google.every(Boolean))
    throw new Error("Configure all three GOOGLE_* values or leave all empty");
  const cloudinary = [e.CLOUDINARY_CLOUD_NAME, e.CLOUDINARY_API_KEY, e.CLOUDINARY_API_SECRET];
  if (cloudinary.some(Boolean) && !cloudinary.every(Boolean))
    throw new Error("Configure all three CLOUDINARY_* values or leave all empty");
  if (e.CLOUDINARY_CLOUD_NAME && !/^[a-zA-Z0-9_-]{1,64}$/.test(e.CLOUDINARY_CLOUD_NAME))
    throw new Error("Invalid CLOUDINARY_CLOUD_NAME");
  if (e.EMAIL_PROVIDER === "smtp" && !e.SMTP_SECURE && !e.SMTP_REQUIRE_TLS)
    throw new Error("SMTP must use implicit TLS or required STARTTLS");
  if (
    e.NODE_ENV === "production" &&
    [...urls, ...(e.GOOGLE_REDIRECT_URI ? [e.GOOGLE_REDIRECT_URI] : [])].some(
      (v) => !v.startsWith("https://"),
    )
  )
    throw new Error("Production URLs require HTTPS");
  return { ...e, origins };
}
export type Config = ReturnType<typeof parseEnv>;
