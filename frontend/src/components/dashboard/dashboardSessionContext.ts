import { createContext } from "react";
import type { Session, AuthUser } from "@/services/auth";

export const DashboardSessionContext = createContext<{
  session: Session;
  staffVersion: number;
  refreshStaff: () => void;
  updateProfile: (user: AuthUser) => void;
} | null>(null);
