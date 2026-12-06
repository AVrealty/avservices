import type { Appointment } from "@/types/assignments";
import { useState } from "react";
import { calendarDays } from "@/utils/customerCalendar";
import { inspectionToday } from "@/utils/inspectionDate";
import { CustomerCalendarDay } from "./CustomerCalendarDay";

export function CustomerAppointmentCalendar({
  month,
  selectedDate,
  visits,
  onSelect,
  from,
  remember,
  role = "customer",
  onOpenVisit,
}: {
  month: string;
  selectedDate: string;
  visits: Appointment[];
  onSelect: (date: string) => void;
  from: string;
  remember: () => void;
  role?: "customer" | "technician";
  onOpenVisit?: (visit: Appointment) => void;
}) {
  const [activeDate, setActiveDate] = useState<string | null>(null);
  const days = calendarDays(month),
    today = inspectionToday();
  const weeks = Array.from({ length: days.length / 7 }, (_, index) =>
    days.slice(index * 7, index * 7 + 7),
  );
  return (
    <table
      aria-label="Appointment calendar"
      className="w-full table-fixed border-collapse text-left"
    >
      <thead>
        <tr>
          {["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map(
            (day) => (
              <th
                key={day}
                scope="col"
                className="border-b border-line bg-slate-50 py-3 text-center text-xs font-medium text-slate-500"
              >
                <span aria-hidden="true" className="sm:hidden">
                  {day.slice(0, 1)}
                </span>
                <span aria-hidden="true" className="hidden sm:inline">
                  {day.slice(0, 3)}
                </span>
                <span className="sr-only">{day}</span>
              </th>
            ),
          )}
        </tr>
      </thead>
      <tbody>
        {weeks.map((week, weekIndex) => (
          <tr key={weekIndex}>
            {week.map((date, dayIndex) => {
              if (!date)
                return (
                  <td key={`empty-${dayIndex}`} className="border border-line bg-slate-50/60" />
                );
              return (
                <CustomerCalendarDay
                  key={date}
                  date={date}
                  today={today}
                  selected={selectedDate === date}
                  appointments={visits.filter((visit) => visit.inspectionDate === date)}
                  onSelect={onSelect}
                  from={from}
                  remember={remember}
                  role={role}
                  onOpenVisit={onOpenVisit}
                  activeDate={activeDate}
                  activate={setActiveDate}
                />
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
