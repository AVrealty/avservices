import type { User } from "../auth/auth.types.js";

export type StaffInput = { fullName: string; email: string; phone?: string };
export type StaffAccount = Pick<
  User,
  "id" | "fullName" | "email" | "phone" | "accountStatus" | "createdAt"
> & { mustChangePassword: boolean; temporaryPasswordExpiresAt: Date | null };
export type StaffCredential = { passwordHash: string; expiresAt: Date; now: Date };
export interface StaffRepository {
  create(
    creatorId: string,
    input: StaffInput,
    credential: StaffCredential,
  ): Promise<StaffAccount | null>;
  resend(creatorId: string, staffId: string, credential: StaffCredential): Promise<StaffAccount>;
  list(page: number): Promise<StaffAccount[]>;
}
