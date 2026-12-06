import { useState } from "react";

export type WorkspaceNavigationMode = "top" | "sidebar";

export function useWorkspaceNavigationPreference(role: "admin" | "staff") {
  const storageKey = `av-services:${role}-navigation`;
  const [mode, setMode] = useState<WorkspaceNavigationMode>(() => {
    try {
      return localStorage.getItem(storageKey) === "sidebar" ? "sidebar" : "top";
    } catch {
      return "top";
    }
  });
  const [storageUnavailable, setStorageUnavailable] = useState(false);
  function changeMode(next: WorkspaceNavigationMode) {
    setMode(next);
    try {
      localStorage.setItem(storageKey, next);
      setStorageUnavailable(false);
    } catch {
      setStorageUnavailable(true);
    }
  }
  return { mode, changeMode, storageUnavailable };
}
