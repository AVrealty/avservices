import { useContext, useRef, useState } from "react";
import { api, ApiError, errorMessage } from "@/services/auth";
import { DashboardSessionContext } from "@/components/dashboard/dashboardSessionContext";
import type { WorkResult } from "@/types/work";

export function useWorkOperation(
  requestId: string,
  version: number,
  saved: (result: WorkResult) => void,
) {
  const context = useContext(DashboardSessionContext);
  const pending = useRef<Record<string, unknown> | null>(null);
  const [busy, setBusy] = useState(false),
    [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  const running = useRef(false);
  async function run(command?: Record<string, unknown>) {
    if (running.current || !context) return undefined;
    const body =
      pending.current ??
      (command && {
        ...command,
        operationKey: crypto.randomUUID(),
        expectedRequestVersion: version,
      });
    if (!body) return undefined;
    pending.current = body;
    running.current = true;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const result = await api<WorkResult>(`/service-work/requests/${requestId}/actions`, {
        body,
        csrfToken: context.session.csrfToken,
      });
      if (result.work.viewerId !== context.session.user.id)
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
      return undefined;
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
    csrfToken: context?.session.csrfToken ?? "",
  };
}
