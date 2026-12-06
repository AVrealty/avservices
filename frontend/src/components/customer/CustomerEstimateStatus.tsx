export function CustomerEstimateStatus({ status }: { status: string }) {
  const label =
    (
      {
        accepted: "Approved",
        sent: "Awaiting your approval",
        changes_requested: "Changes requested",
        superseded: "Replaced by a newer estimate",
        draft: "Being prepared",
      } as Record<string, string>
    )[status] ?? status.replaceAll("_", " ");
  const tone =
    status === "accepted"
      ? "border-green-200 bg-green-50 text-green-800"
      : status === "sent"
        ? "border-amber-200 bg-amber-50 text-amber-800"
        : status === "changes_requested"
          ? "border-orange-200 bg-orange-50 text-orange-900"
          : "border-slate-200 bg-slate-50 text-slate-600";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${tone}`}
    >
      <span className="size-1.5 shrink-0 rounded-full bg-current" />
      {label}
    </span>
  );
}
