import { pgEnum } from "drizzle-orm/pg-core";

export const userRole = pgEnum("user_role", ["customer", "technician", "staff", "admin"]);
export const accountStatus = pgEnum("account_status", ["active", "suspended", "deactivated"]);
export const authProvider = pgEnum("auth_provider", ["password", "google"]);
export const authTokenPurpose = pgEnum("auth_token_purpose", [
  "email_verification",
  "password_reset",
]);
export const mediaAssetStatus = pgEnum("media_asset_status", [
  "ready",
  "pending_deletion",
  "deleted",
]);
export const technicianStatus = pgEnum("technician_status", ["unverified", "verified"]);
