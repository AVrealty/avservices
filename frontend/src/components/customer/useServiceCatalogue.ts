import { useEffect, useState } from "react";
import { api, errorMessage } from "@/services/auth";
import { services } from "@/content/site";
import type { Catalogue } from "@/types/requests";

export function useServiceCatalogue() {
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{ key: number; data?: Catalogue; error?: string } | null>(
    null,
  );
  useEffect(() => {
    let active = true;
    api<Catalogue>("/services")
      .then((data) => {
        if (!Array.isArray(data.services)) throw new Error("The service list could not be loaded.");
        if (active) setResult({ key: retry, data });
      })
      .catch((error) => {
        if (active) setResult({ key: retry, error: errorMessage(error) });
      });
    return () => {
      active = false;
    };
  }, [retry]);
  const current = result?.key === retry ? result : null;
  return {
    categories: current?.data?.services ?? services.map(({ id, name }) => ({ id, name })),
    ready: Boolean(current?.data),
    error: current?.error,
    retry: () => setRetry((value) => value + 1),
  };
}
