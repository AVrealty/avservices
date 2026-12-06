import { AppError } from "../../middleware/errors.js";
import { WindowLimiter } from "../../middleware/rateLimit.js";
import {
  digest,
  randomToken,
  verificationCode,
  verificationDigest,
  passwordResetDigest,
} from "./crypto.js";
import type {
  AuthRepository,
  EmailService,
  GoogleIdentity,
  NewAccount,
  PasswordService,
  Principal,
  User,
} from "./auth.types.js";
import type { Registration } from "./auth.validation.js";
import { logError } from "../../utils/logger.js";

export const NEUTRAL_EMAIL_MESSAGE =
  "If your account needs verification, check your email for an 8-character verification code.";
export const PASSWORD_RESET_MESSAGE =
  "If this email belongs to an active password account, we’ll send an 8-character password reset code. If you registered with Google, use Continue with Google.";
export class AuthService {
  private attempts: WindowLimiter;
  constructor(
    private repo: AuthRepository,
    private passwords: PasswordService,
    private mail: EmailService,
    private verificationSecret: string,
    private now = () => new Date(),
  ) {
    this.attempts = new WindowLimiter(20_000, () => this.now().getTime());
  }
  private token(
    email: string,
    purpose: "email_verification" | "password_reset" = "email_verification",
  ) {
    const raw = verificationCode(),
      now = this.now();
    return {
      raw,
      hash: (purpose === "password_reset" ? passwordResetDigest : verificationDigest)(
        email,
        raw,
        this.verificationSecret,
      ),
      now,
      expiresAt: new Date(now.getTime() + 10 * 60_000),
    };
  }
  private async send(email: string, code: string) {
    try {
      await this.mail.sendVerification(email, code);
    } catch (error) {
      logError("Verification email send failed; account can recover through resend", error);
    }
  }
  async register(input: Registration) {
    await this.assertRegistrationEmailAvailable(input.email);
    const passwordHash = await this.passwords.hash(input.password);
    const user = await this.create({
      fullName: input.fullName,
      email: input.email,
      phone: input.phone,
      role: input.role,
      identity: { provider: "password", passwordHash },
    });
    if (!user) {
      await this.assertRegistrationEmailAvailable(input.email);
      throw new AppError(
        409,
        "EMAIL_ALREADY_REGISTERED",
        "This email is already registered. Please log in to your existing account.",
      );
    }
  }
  private async assertRegistrationEmailAvailable(email: string) {
    const account = await this.repo.findPassword(email);
    if (!account) return;
    if (!account.passwordHash) {
      throw new AppError(
        409,
        "EMAIL_REGISTERED_WITH_GOOGLE",
        "This email is already registered with Google. Use Continue with Google to log in.",
      );
    }
    throw new AppError(
      409,
      "EMAIL_ALREADY_REGISTERED",
      "This email is already registered. Log in using your email and password.",
    );
  }
  private async create(input: NewAccount) {
    const token = this.token(input.email);
    const user = await this.repo.createAccount(input, { method: "email_code", token });
    if (user) await this.send(user.email, token.raw);
    return user;
  }
  async provision(input: Omit<NewAccount, "identity">, password: string) {
    const passwordHash = await this.passwords.hash(password);
    if (input.role === "staff") {
      const user = await this.repo.createAccount(
        { ...input, identity: { provider: "password", passwordHash } },
        { method: "staff", now: this.now() },
      );
      if (user) {
        try {
          await this.mail.sendStaffCredentials(user.email, user.fullName, password);
        } catch {
          logError(
            "Staff credentials email was not confirmed; use admin resend",
            new Error("SMTP delivery failed"),
          );
        }
      }
      return user;
    }
    return this.create({ ...input, identity: { provider: "password", passwordHash } });
  }
  async resend(email: string) {
    const token = this.token(email);
    const user = await this.repo.issueVerification(email, token);
    if (user) await this.send(user.email, token.raw);
  }
  async verify(email: string, code: string) {
    this.attempts.take(`verify:${digest(email)}`, 5, 15 * 60_000);
    if (
      !(await this.repo.consumeVerification(
        email,
        verificationDigest(email, code, this.verificationSecret),
        this.now(),
      ))
    )
      throw new AppError(
        400,
        "INVALID_VERIFICATION_CODE",
        "The email or verification code is incorrect, expired, or already used. Check the details or request a new code.",
      );
  }
  async login(email: string, password: string) {
    // Applies equally to existing/nonexistent emails; hashed keys bound retained PII.
    this.attempts.take(`login:${digest(email)}`, 5, 15 * 60_000);
    const account = await this.repo.findPassword(email);
    if (!(await this.passwords.verify(account?.passwordHash ?? null, password)))
      throw new AppError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
    let expectedPasswordHash = account!.passwordHash!;
    if (
      account!.mustChangePassword &&
      (!account!.temporaryPasswordExpiresAt || account!.temporaryPasswordExpiresAt <= this.now())
    )
      throw new AppError(
        403,
        "TEMPORARY_CREDENTIALS_EXPIRED",
        "Your temporary password has expired. Ask your admin to resend staff credentials, or reset your password.",
      );
    if (this.passwords.needsRehash(expectedPasswordHash)) {
      const next = await this.passwords.hash(password);
      await this.repo.replacePasswordHash(account!.user.id, expectedPasswordHash, next);
      expectedPasswordHash = next;
    }
    return this.session(
      account!.user,
      expectedPasswordHash,
      account!.mustChangePassword ? account!.temporaryPasswordExpiresAt : null,
    );
  }
  async forgotPassword(email: string) {
    this.attempts.take(`forgot:${digest(email)}`, 5, 3_600_000);
    const token = this.token(email, "password_reset");
    const user = await this.repo.issuePasswordReset(email, token);
    if (!user) return;
    try {
      await this.mail.sendPasswordReset(user.email, token.raw);
    } catch (error) {
      logError("Password reset email send failed", error);
    }
  }
  async resetPassword(email: string, code: string, password: string) {
    this.attempts.take(`reset:${digest(email)}`, 5, 15 * 60_000);
    const hash = passwordResetDigest(email, code, this.verificationSecret);
    const account = await this.repo.findPassword(email);
    if (
      account?.mustChangePassword &&
      (await this.passwords.verify(account.passwordHash, password))
    )
      throw new AppError(
        400,
        "PASSWORD_MUST_DIFFER",
        "Choose a new password different from your temporary password.",
      );
    const passwordHash = await this.passwords.hash(password);
    if (
      !(await this.repo.resetPassword(
        email,
        hash,
        passwordHash,
        this.now(),
        account?.passwordHash ?? undefined,
      ))
    )
      throw new AppError(
        400,
        "INVALID_RESET_CODE",
        "The email or reset code is incorrect, expired, or already used. Request a new code and try again.",
      );
  }
  async changePassword(principal: Principal, currentPassword: string, newPassword: string) {
    this.attempts.take(`change:${principal.user.id}`, 5, 15 * 60_000);
    if (!principal.passwordChangeOnly || !principal.mustChangePassword)
      throw new AppError(
        403,
        "PASSWORD_CHANGE_NOT_REQUIRED",
        "Use password recovery to change your password.",
      );
    const account = await this.repo.findPassword(principal.user.email);
    if (!(await this.passwords.verify(account?.passwordHash ?? null, currentPassword)))
      throw new AppError(400, "INVALID_CURRENT_PASSWORD", "The current password is incorrect.");
    if (await this.passwords.verify(account!.passwordHash, newPassword))
      throw new AppError(
        400,
        "PASSWORD_MUST_DIFFER",
        "Choose a new password different from your temporary password.",
      );
    if (
      !(await this.repo.changeTemporaryPassword(
        principal.user.id,
        principal.sessionId,
        account!.passwordHash!,
        await this.passwords.hash(newPassword),
        this.now(),
      ))
    )
      throw new AppError(
        409,
        "PASSWORD_CHANGE_FAILED",
        "Your credentials or session have changed. Log in again to continue.",
      );
  }
  private async session(user: User, expectedPasswordHash?: string, temporaryExpiry?: Date | null) {
    if (user.accountStatus !== "active")
      throw new AppError(
        403,
        "ACCOUNT_UNAVAILABLE",
        "This account cannot sign in. Please contact the team.",
      );
    if (!user.emailVerifiedAt && user.role !== "staff")
      throw new AppError(403, "EMAIL_NOT_VERIFIED", "Verify your email before signing in.");
    const raw = randomToken(),
      now = this.now(),
      expiresAt = new Date(
        temporaryExpiry
          ? Math.min(now.getTime() + 15 * 60_000, temporaryExpiry.getTime())
          : now.getTime() + 24 * 3_600_000,
      );
    if (
      !(await this.repo.createSession(
        user.id,
        digest(raw),
        now,
        expiresAt,
        expectedPasswordHash,
        Boolean(temporaryExpiry),
      ))
    )
      throw new AppError(403, "ACCOUNT_UNAVAILABLE", "This account cannot sign in.");
    const principal = await this.restore(raw);
    return { raw, expiresAt, principal };
  }
  private async assertGoogleEmailAvailable(email: string) {
    const account = await this.repo.findPassword(email);
    if (account?.passwordHash) {
      throw new AppError(
        409,
        "GOOGLE_PASSWORD_LOGIN_REQUIRED",
        "This email is already registered with a password. Use your email and password to log in.",
      );
    }
    if (account) {
      throw new AppError(
        409,
        "GOOGLE_ACCOUNT_CONFLICT",
        "This email already has an account. Use the original sign-in method or contact the team.",
      );
    }
  }
  async google(
    identity: GoogleIdentity,
    intent: { intent: "login" } | { intent: "register"; role: "customer" | "technician" },
  ) {
    const user = await this.repo.findGoogle(identity.subject);
    if (user) {
      if (user.accountStatus !== "active")
        throw new AppError(
          403,
          "ACCOUNT_UNAVAILABLE",
          "This account cannot sign in. Please contact the team.",
        );
      if (!user.emailVerifiedAt) {
        const verified = await this.repo.verifyGoogleEmail(
          user.id,
          identity.subject,
          identity.email,
          this.now(),
        );
        if (!verified)
          throw new AppError(
            403,
            "GOOGLE_EMAIL_MISMATCH",
            "Google could not confirm the email on this account. Please contact the team.",
          );
        return { kind: "session" as const, ...(await this.session(verified)) };
      }
      return { kind: "session" as const, ...(await this.session(user)) };
    }
    await this.assertGoogleEmailAvailable(identity.email);
    if (intent.intent === "login")
      throw new AppError(
        400,
        "GOOGLE_REGISTRATION_REQUIRED",
        "This Google email is not registered with AV Services. Create an account and choose Customer or Technician to get started.",
      );
    const created = await this.repo.createAccount(
      {
        email: identity.email,
        fullName: identity.fullName,
        role: intent.role,
        identity: { provider: "google", subject: identity.subject },
      },
      { method: "google", now: this.now() },
    );
    if (!created) {
      // Reclassify a duplicate-email race without linking or overwriting accounts.
      await this.assertGoogleEmailAvailable(identity.email);
      throw new AppError(
        400,
        "GOOGLE_ACCOUNT_CONFLICT",
        "Unable to create this Google account. Use your original sign-in method or contact the team.",
      );
    }
    return { kind: "session" as const, ...(await this.session(created)) };
  }
  async authenticate(raw?: string): Promise<Principal> {
    const principal = await this.restore(raw);
    if (principal.passwordChangeOnly || principal.mustChangePassword)
      throw new AppError(
        403,
        "PASSWORD_CHANGE_REQUIRED",
        "Change your temporary password before continuing.",
      );
    return principal;
  }
  async restore(raw?: string): Promise<Principal> {
    if (!raw || !/^[A-Za-z0-9_-]{43}$/.test(raw))
      throw new AppError(401, "UNAUTHENTICATED", "Please log in.");
    const principal = await this.repo.findSession(digest(raw), this.now());
    if (!principal)
      throw new AppError(401, "UNAUTHENTICATED", "Your session has expired. Please log in.");
    if (
      principal.user.accountStatus !== "active" ||
      (!principal.user.emailVerifiedAt && principal.user.role !== "staff")
    )
      throw new AppError(403, "ACCOUNT_UNAVAILABLE", "This account cannot access the application.");
    if (
      principal.mustChangePassword &&
      (!principal.temporaryPasswordExpiresAt || principal.temporaryPasswordExpiresAt <= this.now())
    )
      throw new AppError(
        403,
        "TEMPORARY_CREDENTIALS_EXPIRED",
        "Your temporary password has expired. Ask your admin to resend staff credentials, or reset your password.",
      );
    if (principal.user.role === "technician" && !principal.technicianStatus)
      throw new AppError(
        403,
        "TECHNICIAN_PROFILE_MISSING",
        "Your technician profile is unavailable. Please contact the team.",
      );
    return principal;
  }
  async logout(raw?: string) {
    if (raw && /^[A-Za-z0-9_-]{43}$/.test(raw))
      await this.repo.revokeSession(digest(raw), this.now());
  }
}
