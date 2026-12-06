import { createContext } from "react";

export const DashboardHeaderContext = createContext<HTMLElement | null | undefined>(undefined);
export const DashboardHeaderLabelsContext = createContext(true);
