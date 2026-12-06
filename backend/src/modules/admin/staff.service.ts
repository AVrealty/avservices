import { randomInt } from "node:crypto";
import type { PasswordService, EmailService, Principal } from "../auth/auth.types.js";
import type { StaffRepository, StaffInput, StaffAccount } from "./staff.types.js";
import { AppError } from "../../middleware/errors.js";
import { WindowLimiter } from "../../middleware/rateLimit.js";
import { logError } from "../../utils/logger.js";

export function assertAdmin(principal: Principal) {
  if (
    principal.user.role !== "admin" ||
    principal.user.accountStatus !== "active" ||
    principal.passwordChangeOnly ||
    principal.mustChangePassword
  )
    throw new AppError(403, "FORBIDDEN", "Admin access is required.");
}
export class StaffService {
  private limiter: WindowLimiter;
  constructor(
    private repo: StaffRepository,
    private passwords: PasswordService,
    private mail: EmailService,
    private now = () => new Date(),
  ) {
    this.limiter = new WindowLimiter(20_000, () => this.now().getTime());
  }
  private async credential() {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
    const raw = Array.from({ length: 12 }, () => alphabet[randomInt(alphabet.length)]).join("");
    const now = this.now();
    return {
      raw,
      passwordHash: await this.passwords.hash(raw),
      now,
      expiresAt: new Date(now.getTime() + 24 * 3_600_000),
    };
  }
  private async deliver(staff: StaffAccount, password: string) {
    try {
      await this.mail.sendStaffCredentials(staff.email, staff.fullName, password);
      return {
        staff,
        delivery: "accepted" as const,
        message: "Staff account is ready. The credentials email was accepted for sending.",
      };
    } catch (error) {
      // SMTP error objects can contain the complete credentials email. Log a fixed summary only.
      logError(
        "Staff credentials email was not confirmed; use resend to replace credentials",
        new Error("SMTP delivery failed"),
      );
      return {
        staff,
        delivery: "unconfirmed" as const,
        message:
          "The staff account exists, but email delivery could not be confirmed. Resend credentials to send a replacement temporary password.",
      };
    }
  }
  async create(principal: Principal, input: StaffInput) {
    assertAdmin(principal);
    this.limiter.take(`create:${principal.user.id}`, 10, 3_600_000);
    const credential = await this.credential();
    const staff = await this.repo.create(principal.user.id, input, credential);
    if (!staff)
      throw new AppError(
        409,
        "EMAIL_ALREADY_REGISTERED",
        "This email already belongs to an account. No account was changed.",
      );
    return this.deliver(staff, credential.raw);
  }
  async resend(principal: Principal, staffId: string) {
    assertAdmin(principal);
    this.limiter.take(`resend:${staffId}`, 5, 3_600_000);
    const credential = await this.credential();
    const staff = await this.repo.resend(principal.user.id, staffId, credential);
    return this.deliver(staff, credential.raw);
  }
  async list(principal: Principal, page: number) {
    assertAdmin(principal);
    const rows = await this.repo.list(page);
    return { staff: rows.slice(0, 20), page, hasMore: rows.length > 20 };
  }
}
