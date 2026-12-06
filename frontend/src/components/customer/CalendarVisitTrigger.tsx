import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { Appointment } from "@/types/assignments";

export function CalendarVisitTrigger({
  visit,
  role,
  onOpen,
  from,
  remember,
  children,
  className,
  label,
}: {
  visit: Appointment;
  role: "customer" | "technician";
  onOpen?: (visit: Appointment) => void;
  from: string;
  remember: () => void;
  children: ReactNode;
  className: string;
  label?: string;
}) {
  if (role === "technician") {
    return (
      <button
        type="button"
        aria-label={label}
        className={`w-full text-left ${className}`}
        onClick={() => onOpen?.(visit)}
      >
        {children}
      </button>
    );
  }
  return (
    <Link
      to={`/customer/appointments/${visit.id}`}
      state={{ from }}
      onClick={remember}
      aria-label={label}
      className={className}
    >
      {children}
    </Link>
  );
}
