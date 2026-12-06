import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { api, ApiError, errorMessage, type Session } from "@/services/auth";

import { PublicSessionContext } from "./publicSessionContext";

export function PublicSession({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const enabled =
    ["/", "/services", "/how-it-works", "/about", "/contact", "/request-service"].includes(
      pathname,
    ) ||
    pathname === "/account" ||
    /^\/(customer|technician|staff|admin)(\/|$)/.test(pathname);
  return enabled ? <PublicSessionLoader>{children}</PublicSessionLoader> : children;
}

function PublicSessionLoader({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const clear = useCallback(() => {
    setSession(null);
    setError("");
  }, []);
  const retry = useCallback(() => {
    setLoading(true);
    setError("");
    setVersion((value) => value + 1);
  }, []);
  useEffect(() => {
    let active = true;
    api<Session>("/auth/me")
      .then((current) => {
        if (active) setSession(current);
      })
      .catch((error) => {
        if (!active) return;
        setSession(null);
        if (!(error instanceof ApiError && error.status === 401)) setError(errorMessage(error));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [version]);
  return (
    <PublicSessionContext.Provider
      value={{
        session,
        loading,
        error,
        retry,
        clear,
        update: setSession,
      }}
    >
      {children}
    </PublicSessionContext.Provider>
  );
}
