import { Icon } from "@/components/common/Icon";

const previews = [
  {
    label: "SERVICE REQUEST",
    title: "Kitchen sink repair",
    icon: "water",
    status: "Issue reported",
    rows: ["Plumbing", "Photos & issue details"],
    footer: "Next: staff review & inspection",
  },
  {
    label: "YOUR ESTIMATE",
    title: "Review the proposed work",
    icon: "eye",
    status: "Awaiting your approval",
    rows: ["Inspection findings", "Work & required parts"],
    footer: "You approve before repairs begin",
  },
  {
    label: "REPAIR APPOINTMENT",
    title: "Getting ready for the visit",
    icon: "tool",
    status: "Parts confirmed ready",
    rows: ["Estimate approved", "Staff coordinate your technician"],
    footer: "Next: confirm the repair visit",
  },
  {
    label: "COMPLETION REPORT",
    title: "Care through the final check",
    icon: "shield",
    status: "Repair documented",
    rows: ["Work performed recorded", "Staff verify completion"],
    footer: "Request closed after verification",
  },
];

export function WorkflowPreview({ stage }: { stage: number }) {
  const preview = previews[stage];
  return (
    <div aria-hidden="true" className="flex h-full items-center justify-center bg-paper p-5 sm:p-6">
      <div className="w-full max-w-[270px] rounded-lg border border-line bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between gap-2 border-b border-line pb-3">
          <span className="font-mono text-[9px] tracking-wider text-muted">{preview.label}</span>
          <span className="size-1.5 rounded-full bg-brand" />
        </div>
        <div className="mt-4 flex items-start gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded bg-slate-100 text-navy">
            <Icon name={preview.icon} className="size-4" />
          </span>
          <span className="text-sm leading-snug font-semibold text-navy">{preview.title}</span>
        </div>
        <div className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-2 py-1 text-[10px] font-medium text-brand">
          <span className="size-1 rounded-full bg-brand" />
          {preview.status}
        </div>
        <div className="mt-4 space-y-2.5">
          {preview.rows.map((row) => (
            <div key={row} className="flex items-center gap-2 text-[11px] text-muted">
              <Icon name="check" className="size-3 text-navy-soft" />
              {row}
            </div>
          ))}
        </div>
        <div className="mt-4 border-t border-line pt-3 text-[10px] font-medium text-navy">
          {preview.footer}
        </div>
      </div>
    </div>
  );
}
