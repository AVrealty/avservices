import { useContext, useEffect, useState } from "react";
import { api, ApiError, errorMessage } from "@/services/auth";
import { DashboardSessionContext } from "@/components/dashboard/dashboardSessionContext";

export function useCustomerResource<T>(path: string, version = 0) {
  const viewerId = useContext(DashboardSessionContext)?.session.user.id;
  const [retry, setRetry] = useState(0);
  const identityKey = `${viewerId}:${path}`;
  const key = `${identityKey}:${version}:${retry}`;
  const [result, setResult] = useState<{
    key: string;
    identityKey: string;
    data?: T;
    error?: string;
  } | null>(null);
  useEffect(() => {
    let active = true;
    api<T>(path)
      .then((data) => {
        const identity = data as { viewerId?: string };
        if (identity.viewerId && identity.viewerId !== viewerId)
          throw new ApiError(
            "ACCOUNT_CHANGED",
            "Your account changed. Please reload this page.",
            403,
          );
        if (active) setResult({ key, identityKey, data });
      })
      .catch((error) => {
        if (active)
          setResult((previous) => ({
            key,
            identityKey,
            error: errorMessage(error),
            ...(previous?.identityKey === identityKey &&
            !(error instanceof ApiError && [401, 403, 404].includes(error.status))
              ? { data: previous.data }
              : {}),
          }));
      });
    return () => {
      active = false;
    };
  }, [key, path, viewerId, identityKey]);
  return {
    data: result?.identityKey === identityKey ? result.data : undefined,
    error: result?.key === key ? result.error : undefined,
    refreshing: result?.identityKey === identityKey && result?.key !== key,
    reload: () => setRetry((value) => value + 1),
  };
}
