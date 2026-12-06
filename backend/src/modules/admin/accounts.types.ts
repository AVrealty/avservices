import type { Principal, Role } from "../auth/auth.types.js";
import type { MediaAsset } from "../users/profile.types.js";

export type AccountFilters = {
  page: number;
  role?: Role;
  status?: "active" | "suspended" | "deactivated";
  search?: string;
  includeInactive?: boolean;
};
export type AccountStatus = "active" | "suspended" | "deactivated";
export type AccountSummary = { staff: number; total: number; active: number; suspended: number };
export type AccountDetail = {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  role: Role;
  accountStatus: "active" | "suspended" | "deactivated";
  createdAt: Date;
  lastLoginAt: Date | null;
  emailVerifiedAt: Date | null;
  createdBy: string | null;
  technicianStatus: "unverified" | "verified" | null;
  mustChangePassword: boolean;
  avatarPublicId: string | null;
  avatarStatus: string | null;
  avatarResourceType: string | null;
  avatarDeliveryType: string | null;
};
export interface AccountsRepository {
  summary(): Promise<AccountSummary>;
  list(filters: AccountFilters): Promise<AccountDetail[]>;
  get(id: string): Promise<AccountDetail | null>;
  remove(
    principal: Principal,
    id: string,
    confirmationEmail: string,
    now: Date,
  ): Promise<MediaAsset[]>;
  setStatus(
    principal: Principal,
    id: string,
    status: AccountStatus,
    email: string,
    now: Date,
  ): Promise<void>;
}
