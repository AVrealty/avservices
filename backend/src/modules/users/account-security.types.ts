import type { Principal } from "../auth/auth.types.js";
import type { accountEmailChanges } from "../../db/schema/index.js";

export type EmailChange = typeof accountEmailChanges.$inferSelect;
export interface AccountSecurityRepository {
  passwordHash(userId: string): Promise<string | null>;
  changePassword(principal: Principal, previous: string, next: string, now: Date): Promise<boolean>;
  issueEmailChange(principal: Principal, change: EmailChange): Promise<void>;
  confirmEmailChange(
    principal: Principal,
    email: string,
    currentHash: string,
    newHash: string,
    now: Date,
  ): Promise<boolean>;
}
export interface AccountMailer {
  sendAccountCode(email: string, code: string, destination: "current" | "new"): Promise<void>;
  sendAccountEmailChanged(email: string): Promise<void>;
}
