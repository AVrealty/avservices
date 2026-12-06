import { useEffect, useState } from "react";
import { api, errorMessage } from "@/services/auth";
import type { RequestCounts } from "@/types/requests";

export function useAdminAnalytics(preview: boolean) {
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{
    key: number;
    data?: RequestCounts;
    error?: string;
  } | null>(null);
  useEffect(() => {
    if (preview) return;
    let active = true;
    api<RequestCounts>("/admin/request-summary?analytics=true")
      .then((data) => {
        if (
          !data.analytics ||
          !Array.isArray(data.analytics.trend) ||
          !Array.isArray(data.analytics.services) ||
          !Array.isArray(data.analytics.recentActivity)
        ) {
          throw new Error("Request analytics are unavailable. Please try again.");
        }
        if (active) setResult({ key: retry, data });
      })
      .catch((error) => {
        if (active) setResult({ key: retry, error: errorMessage(error) });
      });
    return () => {
      active = false;
    };
  }, [preview, retry]);
  const current = result?.key === retry ? result : null;
  return {
    analytics: current?.data?.analytics,
    counts: current?.data,
    error: current?.error,
    preview,
    retry: () => setRetry((value) => value + 1),
  };
}
