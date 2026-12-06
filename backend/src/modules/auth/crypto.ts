import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

export const randomToken = () => randomBytes(32).toString("base64url");
export const digest = (value: string) => createHash("sha256").update(value).digest("hex");
export const csrfToken = (sessionId: string, secret: string) =>
  createHmac("sha256", secret).update(`csrf:${sessionId}`).digest("base64url");
export function verificationCode() {
  // Exclude visually ambiguous I/O/0/1; guarantee both letters and numbers.
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code: string;
  do {
    code = Array.from({ length: 8 }, () => alphabet[randomInt(alphabet.length)]).join("");
  } while (!/[A-Z]/.test(code) || !/[2-9]/.test(code));
  return code;
}
export const verificationDigest = (email: string, code: string, secret: string) =>
  createHmac("sha256", secret)
    .update(JSON.stringify(["email_verification", email, code]))
    .digest("hex");
export const passwordResetDigest = (email: string, code: string, secret: string) =>
  createHmac("sha256", secret)
    .update(JSON.stringify(["password_reset", email, code]))
    .digest("hex");
export function equalSecret(a: string, b: string) {
  const left = Buffer.from(a),
    right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
