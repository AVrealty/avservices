import { AuthNotice } from "@/components/auth/AuthNotice";
import type { useServiceOperation } from "./useServiceOperation";

export function OperationFeedback({
  operation,
  onRefresh,
}: {
  operation: ReturnType<typeof useServiceOperation>;
  onRefresh: () => void;
}) {
  return (
    <>
      {operation.error && (
        <AuthNotice tone="error" message={operation.error} autoFocus className="mb-5">
          {operation.pending ? (
            <button
              type="button"
              disabled={operation.busy}
              onClick={() => void operation.retry()}
              className="font-semibold underline disabled:opacity-60"
            >
              Retry update
            </button>
          ) : (
            <button type="button" onClick={onRefresh} className="font-semibold underline">
              Refresh service details
            </button>
          )}
        </AuthNotice>
      )}
      {operation.pending && !operation.busy && (
        <AuthNotice
          tone="warning"
          message="Retry this update to confirm its result before making another change."
          className="mb-5"
        />
      )}
      {operation.notice && (
        <AuthNotice tone="success" message={operation.notice} className="mb-5" />
      )}
    </>
  );
}
