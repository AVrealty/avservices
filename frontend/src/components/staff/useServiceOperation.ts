import { useContext, useRef, useState } from "react";
import { api, ApiError, errorMessage } from "@/services/auth";
import { DashboardSessionContext } from "@/components/dashboard/dashboardSessionContext";
import type { SavedRequest } from "@/types/requests";

export function useServiceOperation(onUpdated: (request: SavedRequest) => void) {
  const context = useContext(DashboardSessionContext),
    running = useRef(false);
  const [pending, setPending] = useState<{ path: string; body: object } | null>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  async function send(operation: { path: string; body: object }) {
    if (!context || context.session.user.role !== "staff" || running.current) return false;
    running.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    setPending(operation);
    try {
      const data = await api<{ request: SavedRequest; message: string }>(operation.path, {
        body: operation.body,
        csrfToken: context.session.csrfToken,
      });
      if (!data.request?.id)
        throw new ApiError(
          "INVALID_RESPONSE",
          "The update could not be confirmed. Retry to check its result.",
          502,
        );
      onUpdated(data.request);
      setPending(null);
      setNotice(data.message);
      return true;
    } catch (error) {
      const uncertain = error instanceof ApiError && (error.status === 0 || error.status >= 500);
      if (!uncertain) setPending(null);
      setError(errorMessage(error));
      return false;
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return {
    busy,
    locked: busy || Boolean(pending),
    error,
    notice,
    pending: Boolean(pending),
    perform: (path: string, body: object) =>
      pending
        ? send(pending)
        : send({ path, body: { ...body, operationKey: crypto.randomUUID() } }),
    retry: () => (pending ? send(pending) : Promise.resolve(false)),
  };
}
