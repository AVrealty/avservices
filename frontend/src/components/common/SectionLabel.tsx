import type { ReactNode } from "react";

export function SectionLabel({
  children,
  light = false,
}: {
  children: ReactNode;
  light?: boolean;
}) {
  return (
    <div
      className={`flex items-center gap-3 font-mono text-[11px] leading-relaxed tracking-widest uppercase ${light ? "text-slate-200" : "text-muted"}`}
    >
      <span className={`h-0.5 w-6 shrink-0 ${light ? "bg-rose-300" : "bg-brand"}`} />
      {children}
    </div>
  );
}
