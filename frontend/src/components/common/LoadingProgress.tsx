export function LoadingProgress({
  label = "Updating…",
  announce = true,
}: {
  label?: string;
  announce?: boolean;
}) {
  return (
    <div
      role={announce ? "status" : undefined}
      aria-label={announce ? label : undefined}
      aria-hidden={announce ? undefined : true}
      className="fixed inset-x-0 top-0 z-[60] h-0.5 overflow-hidden bg-brand/10"
    >
      <span className="block h-full w-2/3 bg-brand motion-safe:animate-pulse" />
      <span className="sr-only">{label}</span>
    </div>
  );
}
