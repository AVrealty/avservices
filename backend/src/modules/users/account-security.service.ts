import { createHmac } from "node:crypto";
import type { PasswordService, Principal } from "../auth/auth.types.js";
import { verificationCode } from "../auth/crypto.js";
import { WindowLimiter } from "../../middleware/rateLimit.js";
import { AppError } from "../../middleware/errors.js";
import { logError } from "../../utils/logger.js";
import type { AccountMailer, AccountSecurityRepository } from "./account-security.types.js";

export class AccountSecurityService {
  private limiter = new WindowLimiter();
  constructor(
    private repo: AccountSecurityRepository,
    private passwords: PasswordService,
    private mail: AccountMailer,
    private secret: string,
    private now = () => new Date(),
  ) {}
  private hash(principal: Principal, email: string, purpose: string, code: string) {
    return createHmac("sha256", this.secret)
      .update(
        JSON.stringify([
          "account-email-change",
          principal.user.id,
          principal.sessionId,
          principal.user.email,
          email,
          purpose,
          code,
        ]),
      )
      .digest("hex");
  }
  async settings(principal: Principal) {
    return { hasPassword: Boolean(await this.repo.passwordHash(principal.user.id)) };
  }
  async changePassword(principal: Principal, current: string, next: string) {
    this.limiter.take(`password:${principal.user.id}`, 5, 15 * 60000);
    const hash = await this.repo.passwordHash(principal.user.id);
    if (!hash)
      throw new AppError(
        400,
        "GOOGLE_PASSWORD",
        "Your account uses Google sign-in. Manage your password through Google.",
      );
    if (!(await this.passwords.verify(hash, current)))
      throw new AppError(400, "INVALID_CURRENT_PASSWORD", "The current password is incorrect.");
    if (await this.passwords.verify(hash, next))
      throw new AppError(400, "PASSWORD_MUST_DIFFER", "Choose a different new password.");
    if (
      !(await this.repo.changePassword(
        principal,
        hash,
        await this.passwords.hash(next),
        this.now(),
      ))
    )
      throw new AppError(
        409,
        "ACCOUNT_CHANGED",
        "Your account has changed. Refresh and try again.",
      );
  }
  async requestEmail(principal: Principal, email: string) {
    this.limiter.take(`email-send:${principal.user.id}`, 5, 3600000);
    if (email === principal.user.email)
      throw new AppError(400, "EMAIL_UNCHANGED", "Enter a different email address.");
    const current = verificationCode(),
      next = verificationCode(),
      now = this.now();
    await this.repo.issueEmailChange(principal, {
      userId: principal.user.id,
      sessionId: principal.sessionId,
      currentEmail: principal.user.email,
      newEmail: email,
      currentCodeHash: this.hash(principal, email, "current", current),
      newCodeHash: this.hash(principal, email, "new", next),
      createdAt: now,
      expiresAt: new Date(now.getTime() + 600000),
      windowStart: now,
      sends: 1,
      attempts: 0,
    });
    try {
      await this.mail.sendAccountCode(principal.user.email, current, "current");
      await this.mail.sendAccountCode(email, next, "new");
    } catch {
      throw new AppError(
        503,
        "EMAIL_DELIVERY_FAILED",
        "We could not send both verification emails. Your email has not changed. Try again in a minute.",
      );
    }
  }
  async confirmEmail(principal: Principal, email: string, current: string, next: string) {
    this.limiter.take(`email-confirm:${principal.user.id}`, 5, 15 * 60000);
    if (
      !(await this.repo.confirmEmailChange(
        principal,
        email,
        this.hash(principal, email, "current", current),
        this.hash(principal, email, "new", next),
        this.now(),
      ))
    )
      throw new AppError(
        400,
        "INVALID_EMAIL_CHANGE_CODE",
        "The codes are incorrect, expired or already used. Request new codes if needed.",
      );
    try {
      await this.mail.sendAccountEmailChanged(principal.user.email);
    } catch (error) {
      logError("Account email change notification failed", error);
    }
  }
}
