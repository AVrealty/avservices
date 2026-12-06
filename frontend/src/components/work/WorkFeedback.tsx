import { AuthNotice } from "@/components/auth/AuthNotice";
import type { WorkOperation } from "@/types/work";
export function WorkFeedback({
  operation,
  refresh,
}: {
  operation: WorkOperation;
  refresh: () => void;
}) {
  return (
    <>
      {operation.error && (
        <AuthNotice tone="error" message={operation.error} className="mb-4">
          {operation.uncertain ? (
            <button className="font-semibold underline" onClick={() => void operation.run()}>
              Retry saved action
            </button>
          ) : (
            <button className="font-semibold underline" onClick={refresh}>
              Refresh request
            </button>
          )}
        </AuthNotice>
      )}
      {operation.success && (
        <AuthNotice tone="success" message={operation.success} className="mb-4" />
      )}
    </>
  );
}
