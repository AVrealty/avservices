import type { Role } from "./auth";
export type AccountSummary = { staff: number; total: number; active: number; suspended: number };
export type AdminAccount = {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  role: Role;
  accountStatus: "active" | "suspended" | "deactivated";
  avatarUrl: string | null;
  createdAt: string;
  lastLoginAt: string | null;
  emailVerifiedAt: string | null;
  emailVerificationRequired: boolean;
  technicianStatus: "unverified" | "verified" | null;
  mustChangePassword: boolean;
};
export type AccountsPage = { accounts: AdminAccount[]; page: number; hasMore: boolean };
