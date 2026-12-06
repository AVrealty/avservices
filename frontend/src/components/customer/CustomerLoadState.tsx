import { AuthNotice } from "@/components/auth/AuthNotice";
import { SectionLoadingSkeleton } from "@/components/common/PageLoadingSkeleton";
export function CustomerLoadState({
  error,
  retry,
  label = "Loading…",
}: {
  error?: string;
  retry: () => void;
  label?: string;
}) {
  return error ? (
    <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-950">
      <AuthNotice tone="error" message={error} />
      <p>Unable to load this information.</p>
      <button type="button" onClick={retry} className="mt-3 font-semibold underline">
        Try again
      </button>
    </div>
  ) : (
    <SectionLoadingSkeleton label={label} />
  );
}
