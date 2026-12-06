import { useContext, useRef, useState } from "react";
import { api, ApiError, errorMessage } from "@/services/auth";
import { DashboardSessionContext } from "@/components/dashboard/dashboardSessionContext";
import type { CustomerActionResult } from "@/types/customer";

export function useCustomerOperation(
  requestId: string,
  version: number,
  saved: (result: CustomerActionResult) => void,
) {
  const session = useContext(DashboardSessionContext)?.session;
  const pending = useRef<Record<string, unknown> | null>(null),
    running = useRef(false);
  const [busy, setBusy] = useState(false),
    [uncertain, setUncertain] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  async function run(command?: Record<string, unknown>) {
    if (!session || running.current) return;
    const body =
      pending.current ??
      (command && {
        ...command,
        expectedRequestVersion: version,
        operationKey: crypto.randomUUID(),
      });
    if (!body) return;
    pending.current = body;
    running.current = true;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const result = await api<CustomerActionResult>(`/customer/requests/${requestId}/actions`, {
        body,
        csrfToken: session.csrfToken,
      });
      if (result.overview?.viewerId !== session.user.id || result.overview.id !== requestId)
        throw new Error("Your account changed. Reload this page before continuing.");
      pending.current = null;
      setUncertain(false);
      saved(result);
      setSuccess(result.message);
      return result;
    } catch (cause) {
      const retry = !(cause instanceof ApiError) || cause.status === 0 || cause.status >= 500;
      if (!retry) pending.current = null;
      setUncertain(retry);
      setError(errorMessage(cause));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return {
    run,
    busy,
    uncertain,
    error,
    success,
    locked: busy || uncertain,
    csrfToken: session?.csrfToken ?? "",
  };
}
