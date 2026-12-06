const journey = [
  { title: "Request received", detail: "We’ve got the details." },
  { title: "Inspection completed", detail: "A closer look, a clearer plan." },
  { title: "Estimate approved", detail: "You gave the go-ahead." },
  { title: "Your technician is scheduled", detail: "Tomorrow · 10:00 AM" },
  { title: "Home, happy again.", detail: "Repair, review, and close." },
];

export function ServiceJourneyPhone() {
  return (
    <div className="relative mx-auto w-[calc(100%-2rem)] max-w-[350px] -rotate-3 rounded-[44px] border-[8px] border-navy bg-paper px-5 pt-14 pb-6 shadow-xl sm:px-6">
      <div
        aria-hidden="true"
        className="absolute top-3 left-1/2 h-5 w-24 -translate-x-1/2 rounded-full bg-navy"
      />
      <div className="flex items-center gap-2 text-2xl font-semibold text-navy">
        <span aria-hidden="true">⌂</span> AV{" "}
        <span className="border-l border-line pl-2 font-mono text-[10px] font-normal tracking-[.12em]">
          HOME SERVICES
        </span>
      </div>
      <div className="mt-8 font-mono text-[10px] tracking-[.12em] text-muted">
        YOUR HOME, IN GOOD HANDS
      </div>
      <h3 className="mt-3 text-2xl leading-tight">Kitchen sink repair</h3>
      <div className="mt-4 inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
        <span aria-hidden="true" className="size-2 rounded-full bg-emerald-600" />
        Repair scheduled
      </div>
      <ol className="mt-7">
        {journey.map((step, index) => (
          <li
            key={step.title}
            aria-current={index === 3 ? "step" : undefined}
            className={`relative flex gap-3 pb-6 last:pb-0 ${index === 4 ? "text-slate-500" : "text-navy"}`}
          >
            {index < journey.length - 1 && (
              <span
                aria-hidden="true"
                className="absolute top-7 bottom-0 left-3.5 border-l border-line"
              />
            )}
            <span
              aria-hidden="true"
              className={`relative grid size-7 shrink-0 place-items-center rounded-full text-xs font-medium ${index < 3 ? "bg-navy text-white" : index === 3 ? "bg-brand text-white" : "border border-line bg-paper text-muted"}`}
            >
              {index < 3 ? "✓" : index + 1}
            </span>
            <div className="pt-1">
              <b className={`block text-sm leading-tight ${index === 3 ? "text-brand" : ""}`}>
                {step.title}
              </b>
              <small className="mt-1 block text-xs leading-relaxed text-muted">{step.detail}</small>
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-7 flex items-center gap-3 rounded-xl border border-line bg-white p-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-semibold text-navy">
          MR
        </span>
        <div>
          <b className="block text-sm text-navy">Michael Reed</b>
          <small className="mt-1 block text-[11px] text-muted">Illustrative technician</small>
        </div>
        <span aria-hidden="true" className="ml-auto text-emerald-700">
          ✓
        </span>
      </div>
    </div>
  );
}
