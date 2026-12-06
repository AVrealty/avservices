import type { users } from "../../db/schema/index.js";

export type User = typeof users.$inferSelect;
export type Role = User["role"];
export type PublicRole = Extract<Role, "customer" | "technician">;
export type Principal = {
  user: User;
  technicianStatus: "unverified" | "verified" | null;
  sessionId: string;
  avatarUrl?: string | null;
  passwordChangeOnly?: boolean;
  mustChangePassword?: boolean;
  temporaryPasswordExpiresAt?: Date | null;
};
export type NewAccount = {
  fullName: string;
  email: string;
  phone?: string;
  role: Role;
  createdBy?: string;
  bootstrap?: boolean;
  identity:
    { provider: "password"; passwordHash: string } | { provider: "google"; subject: string };
};
export type TokenInput = { hash: string; expiresAt: Date; now: Date };
export type AccountVerification =
  | { method: "email_code"; token: TokenInput }
  | { method: "google"; now: Date }
  | { method: "staff"; now: Date };

export interface AuthRepository {
  createAccount(account: NewAccount, verification: AccountVerification): Promise<User | null>;
  findPassword(email: string): Promise<{
    user: User;
    passwordHash: string | null;
    mustChangePassword?: boolean;
    temporaryPasswordExpiresAt?: Date | null;
  } | null>;
  replacePasswordHash(userId: string, previous: string, next: string): Promise<void>;
  findGoogle(subject: string): Promise<User | null>;
  verifyGoogleEmail(
    userId: string,
    subject: string,
    email: string,
    now: Date,
  ): Promise<User | null>;
  issueVerification(email: string, token: TokenInput): Promise<User | null>;
  consumeVerification(email: string, hash: string, now: Date): Promise<boolean>;
  issuePasswordReset(email: string, token: TokenInput): Promise<User | null>;
  resetPassword(
    email: string,
    hash: string,
    passwordHash: string,
    now: Date,
    expectedPasswordHash?: string,
  ): Promise<boolean>;
  changeTemporaryPassword(
    userId: string,
    sessionId: string,
    previous: string,
    next: string,
    now: Date,
  ): Promise<boolean>;
  createSession(
    userId: string,
    hash: string,
    now: Date,
    expiresAt: Date,
    expectedPasswordHash?: string,
    passwordChangeOnly?: boolean,
  ): Promise<boolean>;
  findSession(hash: string, now: Date): Promise<Principal | null>;
  revokeSession(hash: string, now: Date): Promise<void>;
}
export interface EmailService {
  sendVerification(email: string, code: string): Promise<void>;
  sendPasswordReset(email: string, code: string): Promise<void>;
  sendStaffCredentials(email: string, fullName: string, password: string): Promise<void>;
}
export interface PasswordService {
  hash(password: string): Promise<string>;
  verify(hash: string | null, password: string): Promise<boolean>;
  needsRehash(hash: string): boolean;
}
export interface GoogleIdentity {
  subject: string;
  email: string;
  fullName: string;
}
export interface GoogleProvider {
  authorizationUrl(state: string, nonce: string, challenge: string): string;
  exchange(code: string, verifier: string, nonce: string): Promise<GoogleIdentity>;
}
