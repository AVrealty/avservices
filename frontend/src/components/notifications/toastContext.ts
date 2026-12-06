import { createContext, type ReactNode } from "react";

export type ToastTone = "success" | "error" | "warning";
export type ToastMessage = {
  id: string;
  tone: ToastTone;
  message: string;
  children?: ReactNode;
};

export const ToastContext = createContext<{
  show: (notice: ToastMessage) => void;
  dismiss: (id: string) => void;
} | null>(null);
