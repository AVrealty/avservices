import { z } from "zod";
import { phoneNumber } from "../users/phone.validation.js";

export const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
export const fullName = z
  .string()
  .trim()
  .min(1)
  .max(150)
  .refine((v) => !/[\u0000-\u001f\u007f]/.test(v), "Invalid name");
export const password = z.string().min(12).max(128);
export const publicRole = z.enum(["customer", "technician"]);
export const registerSchema = z
  .object({
    fullName,
    email,
    password,
    phone: phoneNumber.optional(),
    role: publicRole,
  })
  .strict();
export const loginSchema = z.object({ email, password: z.string().min(1).max(128) }).strict();
export const resendSchema = z.object({ email }).strict();
export const verificationSchema = z
  .object({
    email,
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{8}$/, "Enter the 8-character verification code"),
  })
  .strict();
export const googleStartSchema = z
  .discriminatedUnion("intent", [
    z.object({ intent: z.literal("login") }).strict(),
    z
      .object({
        intent: z.literal("register"),
        role: publicRole,
        serviceRequest: z.boolean().optional(),
      })
      .strict(),
  ])
  .refine(
    (v) => v.intent !== "register" || !v.serviceRequest || v.role === "customer",
    "Service requests require a customer account",
  );
export type Registration = z.infer<typeof registerSchema>;
export const resetPasswordSchema = verificationSchema.extend({ password }).strict();
export const changePasswordSchema = z
  .object({ currentPassword: z.string().min(1).max(128), newPassword: password })
  .strict();
