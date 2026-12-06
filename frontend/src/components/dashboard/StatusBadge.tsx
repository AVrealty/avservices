export function StatusBadge({ status }: { status: string }) {
  const color = ["Closed", "verified", "active"].includes(status)
    ? "border-green-200 bg-green-50 text-green-800"
    : ["Awaiting approval", "Waiting for parts", "Awaiting verification", "unverified"].includes(
          status,
        )
      ? "border-orange-200 bg-orange-50 text-orange-900"
      : status === "suspended"
        ? "border-red-200 bg-red-50 text-red-800"
        : "border-slate-200 bg-slate-50 text-slate-700";
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium capitalize ${color}`}
    >
      <span className="size-1.5 rounded-full bg-current" />
      {status}
    </span>
  );
}
