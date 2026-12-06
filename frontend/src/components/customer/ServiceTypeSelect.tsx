import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "@/components/common/Icon";
import type { ServiceCategory } from "@/types/requests";

export function ServiceTypeSelect({
  value,
  categories,
  onChange,
  disabled = false,
  error,
}: {
  value: string[];
  categories: ServiceCategory[];
  onChange: (value: string[]) => void;
  disabled?: boolean;
  error?: string;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const options = [
    ...categories,
    ...value
      .filter((id) => !categories.some((category) => category.id === id))
      .map((id) => ({ id, name: `${id} (unavailable)` })),
  ];
  const selected = value.map((id) => options.find((category) => category.id === id)?.name ?? id);
  useEffect(() => {
    if (!open || disabled) return;
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open, disabled]);
  function close() {
    setOpen(false);
    trigger.current?.focus();
  }
  return (
    <div
      ref={root}
      className="relative"
      onBlurCapture={(event) => {
        if (
          !(event.relatedTarget instanceof Node) ||
          !event.currentTarget.contains(event.relatedTarget)
        )
          setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
      }}
    >
      <label htmlFor={`${id}-trigger`} className="mb-2 block text-base font-medium">
        Service types <span className="text-brand">*</span>
      </label>
      <button
        ref={trigger}
        id={`${id}-trigger`}
        type="button"
        aria-label="Service types"
        aria-describedby={`${id}-selection`}
        aria-haspopup="dialog"
        aria-expanded={open && !disabled}
        aria-controls={open && !disabled ? `${id}-options` : undefined}
        aria-invalid={Boolean(error)}
        disabled={disabled}
        onClick={() => setOpen((previous) => !previous)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setOpen(true);
            requestAnimationFrame(() =>
              root.current?.querySelector<HTMLInputElement>('input[type="checkbox"]')?.focus(),
            );
          }
        }}
        className="flex min-h-12 w-full items-center justify-between gap-3 rounded border border-slate-300 bg-white px-3 py-3 text-left text-base text-navy disabled:opacity-60"
      >
        <span id={`${id}-selection`} className="min-w-0 break-words">
          {selected.length ? selected.join(", ") : "Select service types"}
        </span>
        <Icon name="chevron" className={`size-4 shrink-0 ${open ? "-rotate-90" : "rotate-90"}`} />
      </button>
      {open && !disabled && (
        <div
          id={`${id}-options`}
          role="dialog"
          aria-label="Choose service types"
          className="absolute top-full right-0 left-0 z-30 mt-2 rounded-lg border border-line bg-white p-2 shadow-lg"
        >
          <div className="max-h-72 overflow-y-auto overscroll-contain">
            {options.map((category) => (
              <label
                key={category.id}
                className="flex cursor-pointer items-center gap-3 rounded px-3 py-3 text-sm hover:bg-slate-50 focus-within:bg-slate-50"
              >
                <input
                  type="checkbox"
                  checked={value.includes(category.id)}
                  disabled={!value.includes(category.id) && value.length >= 10}
                  onChange={() =>
                    onChange(
                      value.includes(category.id)
                        ? value.filter((id) => id !== category.id)
                        : [...value, category.id],
                    )
                  }
                  className="size-4 shrink-0 accent-brand disabled:opacity-50"
                />
                <span>{category.name}</span>
              </label>
            ))}
          </div>
          <div className="flex items-center justify-between border-t border-line px-3 pt-2">
            <span className="text-xs text-muted">{value.length} selected</span>
            <button
              type="button"
              onClick={close}
              className="rounded px-3 py-2 text-sm font-semibold text-brand"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
