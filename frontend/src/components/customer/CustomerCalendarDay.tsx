import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarVisitTrigger } from "./CalendarVisitTrigger";
import type { Appointment } from "@/types/assignments";
import { Icon } from "@/components/common/Icon";
import { inspectionDateLabel } from "@/utils/inspectionDate";
import { visitColor, visitState } from "@/utils/customerCalendar";

export function CustomerCalendarDay({
  date,
  today,
  selected,
  appointments,
  onSelect,
  from,
  remember,
  activeDate,
  activate,
  role = "customer",
  onOpenVisit,
}: {
  date: string;
  today: string;
  selected: boolean;
  appointments: Appointment[];
  onSelect: (date: string) => void;
  from: string;
  remember: () => void;
  activeDate: string | null;
  activate: (date: string) => void;
  role?: "customer" | "technician";
  onOpenVisit?: (visit: Appointment) => void;
}) {
  const [position, setPosition] = useState<{
    left: number;
    top: number;
    width: number;
    maxHeight: number;
    above: boolean;
  } | null>(null);
  const cell = useRef<HTMLTableCellElement>(null),
    popup = useRef<HTMLDivElement>(null),
    trigger = useRef<HTMLButtonElement>(null);
  const closing = useRef<ReturnType<typeof setTimeout> | null>(null),
    suppressFocus = useRef(false);
  const id = useId(),
    label = inspectionDateLabel(date),
    count = appointments.length;
  const first = appointments[0];
  const cancelClose = () => {
    if (closing.current) clearTimeout(closing.current);
    closing.current = null;
  };
  function open() {
    cancelClose();
    if (role === "technician") return;
    if (!count || suppressFocus.current || !cell.current) return;
    const rect = cell.current.getBoundingClientRect(),
      width = Math.min(360, window.innerWidth - 24);
    const below = window.innerHeight - rect.bottom - 20,
      above = below < 180 && rect.top > below;
    setPosition({
      left: Math.max(
        12,
        Math.min(rect.left + rect.width / 2 - width / 2, window.innerWidth - width - 12),
      ),
      top: above ? rect.top - 8 : rect.bottom + 8,
      width,
      maxHeight: Math.max(100, Math.min(360, above ? rect.top - 20 : below)),
      above,
    });
    activate(date);
  }
  function close(restoreFocus = false) {
    cancelClose();
    setPosition(null);
    if (restoreFocus) {
      suppressFocus.current = true;
      trigger.current?.focus();
      suppressFocus.current = false;
    }
  }
  function scheduleClose() {
    cancelClose();
    closing.current = setTimeout(() => {
      if (
        !cell.current?.contains(document.activeElement) &&
        !popup.current?.contains(document.activeElement)
      )
        setPosition(null);
    }, 160);
  }
  function blur(event: React.FocusEvent) {
    if (
      !cell.current?.contains(event.relatedTarget) &&
      !popup.current?.contains(event.relatedTarget)
    )
      scheduleClose();
  }
  useEffect(
    () => () => {
      if (closing.current) clearTimeout(closing.current);
    },
    [],
  );
  const expanded = Boolean(position) && activeDate === date;
  useEffect(() => {
    if (!expanded) return;
    const pointer = (event: PointerEvent) => {
      if (
        !cell.current?.contains(event.target as Node) &&
        !popup.current?.contains(event.target as Node)
      )
        setPosition(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setPosition(null);
        if (popup.current?.contains(document.activeElement)) {
          suppressFocus.current = true;
          trigger.current?.focus();
          suppressFocus.current = false;
        }
      }
    };
    const move = (event: Event) => {
      if (!(event.target instanceof Node) || !popup.current?.contains(event.target))
        setPosition(null);
    };
    document.addEventListener("pointerdown", pointer);
    document.addEventListener("keydown", escape);
    window.addEventListener("resize", move);
    window.addEventListener("scroll", move, true);
    return () => {
      document.removeEventListener("pointerdown", pointer);
      document.removeEventListener("keydown", escape);
      window.removeEventListener("resize", move);
      window.removeEventListener("scroll", move, true);
    };
  }, [expanded]);
  if (role === "technician") {
    return (
      <td className={`border border-line align-top ${selected ? "bg-red-50/40" : "bg-white"}`}>
        <button
          type="button"
          onClick={() => onSelect(date)}
          aria-label={`${label}, ${count} ${count === 1 ? "visit" : "visits"}`}
          aria-pressed={selected}
          aria-current={today === date ? "date" : undefined}
          className="flex min-h-11 w-full items-center justify-between p-2 text-sm"
        >
          <span
            className={`flex size-7 items-center justify-center rounded-full ${today === date ? "bg-brand text-white" : selected ? "font-bold text-brand" : ""}`}
          >
            {Number(date.slice(-2))}
          </span>
          {count > 0 && <span className="text-xs font-semibold text-blue-700">{count}</span>}
        </button>
        <div className="min-h-12 space-y-1 px-1 pb-2">
          {appointments.map((visit) => (
            <button
              key={visit.id}
              type="button"
              onClick={() => onOpenVisit?.(visit)}
              aria-label={`Select request: ${visit.services?.join(", ") || "Home service"}, ${visit.reference}, ${label}`}
              className={`block min-h-11 w-full rounded-md border border-l-2 p-1.5 text-left hover:ring-2 hover:ring-blue-300 ${visitColor(visitState(visit))}`}
            >
              <strong className="block truncate text-[11px]">
                {visit.services?.join(" & ") || visit.reference}
              </strong>
              <span className="hidden truncate text-[10px] sm:block">{visit.city}</span>
            </button>
          ))}
        </div>
      </td>
    );
  }
  return (
    <td
      ref={cell}
      onMouseEnter={open}
      onMouseLeave={scheduleClose}
      onFocus={open}
      onBlur={blur}
      className={`h-16 border border-line align-top sm:h-20 ${selected ? "bg-red-50/40" : "bg-white"}`}
    >
      <button
        ref={trigger}
        type="button"
        onClick={() => {
          onSelect(date);
          open();
        }}
        aria-label={`${label}, ${count} ${count === 1 ? "visit" : "visits"}`}
        aria-pressed={selected}
        aria-current={today === date ? "date" : undefined}
        aria-haspopup={count ? "dialog" : undefined}
        aria-expanded={count ? expanded : undefined}
        aria-controls={expanded ? id : undefined}
        className={`flex min-h-11 w-full items-center justify-between gap-0.5 p-1 text-xs sm:p-2 sm:text-sm ${selected ? "font-bold text-brand" : "text-navy"}`}
      >
        <span
          className={`flex size-5 shrink-0 items-center justify-center rounded-full sm:size-7 ${today === date ? "bg-brand font-semibold text-white" : ""}`}
        >
          {Number(date.slice(-2))}
        </span>
        {count > 0 && (
          <span
            className="flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-bold text-white sm:h-6 sm:min-w-6 sm:px-1.5 sm:text-xs"
            aria-hidden="true"
          >
            {count}
          </span>
        )}
      </button>
      {first && (
        <div className={`relative mx-1 mb-2 ${count > 1 ? "pb-2" : ""}`}>
          {count > 2 && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-2 bottom-0 h-10 rounded-md border border-blue-200 bg-blue-100"
            />
          )}
          {count > 1 && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-1 bottom-1 h-10 rounded-md border border-blue-200 bg-blue-50"
            />
          )}
          <CalendarVisitTrigger
            visit={first}
            role={role}
            from={from}
            remember={remember}
            onOpen={(visit) => {
              close();
              onOpenVisit?.(visit);
            }}
            label={`View appointment: ${(first.services ?? []).join(", ") || "Home service"} with ${first.technicianName}, ${label}, ${visitState(first)}`}
            className={`relative z-10 hidden rounded-md border border-l-2 px-2 py-1.5 sm:block ${visitColor(visitState(first))}`}
          >
            <strong className="block truncate text-[11px] leading-snug">
              {first.services?.join(" · ") || "Home service visit"}
            </strong>
            <span className="mt-0.5 block truncate text-[10px]">{first.technicianName}</span>
            {count > 1 && (
              <span className="mt-0.5 block text-[10px] font-semibold">+{count - 1} more</span>
            )}
          </CalendarVisitTrigger>
          <button
            type="button"
            onClick={() => {
              onSelect(date);
              open();
            }}
            aria-label={`Show ${count} visits on ${label}`}
            className="relative z-10 flex w-full justify-center rounded-md border border-blue-200 bg-blue-50 py-2 text-blue-700 sm:hidden"
          >
            <Icon name="calendar" className="size-3.5" />
          </button>
        </div>
      )}
      {expanded &&
        position &&
        createPortal(
          <div
            ref={popup}
            id={id}
            role="dialog"
            aria-label={`Visits on ${label}`}
            onMouseEnter={cancelClose}
            onMouseLeave={scheduleClose}
            onFocus={cancelClose}
            onBlur={blur}
            className="fixed z-[150] flex flex-col overflow-hidden rounded-xl border border-line bg-white text-navy shadow-xl shadow-slate-900/20"
            style={{
              left: position.left,
              top: position.top,
              width: position.width,
              maxHeight: position.maxHeight,
              transform: position.above ? "translateY(-100%)" : undefined,
            }}
          >
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-4 py-3">
              <div>
                <h3 className="text-sm font-semibold">{label}</h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  {count} {count === 1 ? "visit" : "visits"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => close(true)}
                aria-label="Close visit popup"
                className="flex size-8 items-center justify-center rounded-lg hover:bg-slate-100"
              >
                <Icon name="close" className="size-4" />
              </button>
            </div>
            <ul className="min-h-0 space-y-2 overflow-y-auto overscroll-contain p-3">
              {appointments.map((visit) => (
                <li key={visit.id}>
                  <CalendarVisitTrigger
                    visit={visit}
                    role={role}
                    from={from}
                    remember={remember}
                    onOpen={(selected) => {
                      close(true);
                      onOpenVisit?.(selected);
                    }}
                    className={`block rounded-lg border p-3 hover:shadow-sm ${visitColor(visitState(visit))}`}
                  >
                    <strong className="block break-words text-sm">
                      {visit.services?.join(" · ") || "Home service visit"}
                    </strong>
                    <span className="mt-2 flex items-center gap-2 text-xs">
                      <Icon name="user" className="size-3.5" />
                      {visit.technicianName}
                    </span>
                    <span className="mt-2 flex justify-between gap-2 text-[11px]">
                      <span>{visit.reference}</span>
                      <span>{visitState(visit)}</span>
                    </span>
                  </CalendarVisitTrigger>
                </li>
              ))}
            </ul>
          </div>,
          document.body,
        )}
    </td>
  );
}
