export type StaffAccount = {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  accountStatus: "active" | "suspended" | "deactivated";
  createdAt: string;
  mustChangePassword: boolean;
  temporaryPasswordExpiresAt: string | null;
};
export type StaffResult = {
  staff: StaffAccount;
  delivery: "accepted" | "unconfirmed";
  message: string;
};
export type StaffPage = { staff: StaffAccount[]; page: number; hasMore: boolean };
