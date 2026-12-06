import { createContext, useContext } from "react";
import type { Session } from "@/services/auth";

export const PublicSessionContext = createContext<{
  session: Session | null;
  loading: boolean;
  error: string;
  retry: () => void;
  clear: () => void;
  update: (session: Session) => void;
}>({ session: null, loading: true, error: "", retry: () => {}, clear: () => {}, update: () => {} });

export const usePublicSession = () => useContext(PublicSessionContext);
