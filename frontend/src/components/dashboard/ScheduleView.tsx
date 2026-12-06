import { useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "@/components/common/Icon";
import type { WorkspaceProps } from "@/types/dashboard";
import { DashboardHeader } from "./DashboardHeader";
import { EmptyState } from "./EmptyState";

const dateKey = (date: string) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Chicago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(date));
export function ScheduleView({ user, basePath, data }: WorkspaceProps) {
  const initialDate = data.preview
    ? data.requests.find((record) => record.appointment)?.appointment?.startsAt
    : undefined;
  const [month, setMonth] = useState(() => {
    const key = dateKey(initialDate ?? new Date().toISOString());
    return new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, 1);
  });
  const [day, setDay] = useState("");
  const monthKey = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}`;
  const visits = data.requests.filter(
    (record) =>
      record.appointment &&
      record.status !== "Closed" &&
      dateKey(record.appointment.startsAt).startsWith(monthKey),
  );
  const visible = visits.filter((record) => !day || dateKey(record.appointment!.startsAt) === day);
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  return (
    <>
      <DashboardHeader
        title={
          user.role === "customer"
            ? "Appointments"
            : user.role === "technician"
              ? "My schedule"
              : "Service calendar"
        }
        description={
          user.role === "customer"
            ? "Your inspection and repair visits, together in one place."
            : user.role === "technician"
              ? "Plan your day around the jobs assigned to you."
              : "Coordinate inspection and repair appointments across your team."
        }
      />
      <div className="grid items-start gap-6 xl:grid-cols-[380px_minmax(0,1fr)]">
        <section
          className="rounded-xl border border-line bg-white p-5 sm:p-6"
          aria-label="Appointment calendar"
        >
          <div className="mb-6 flex items-center justify-between">
            <h2 className="text-lg">
              {new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" }).format(month)}
            </h2>
            <div className="flex gap-2">
              {[-1, 1].map((direction) => (
                <button
                  key={direction}
                  type="button"
                  aria-label={direction === -1 ? "Previous month" : "Next month"}
                  onClick={() => {
                    setMonth(new Date(month.getFullYear(), month.getMonth() + direction, 1));
                    setDay("");
                  }}
                  className="grid size-9 place-items-center rounded-lg border border-line hover:bg-slate-50"
                >
                  <Icon
                    name="chevron"
                    className={`size-4 ${direction === -1 ? "rotate-180" : ""}`}
                  />
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center">
            <div className="col-span-7 grid grid-cols-7 text-xs text-muted">
              {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((label) => (
                <span key={label} className="pb-3">
                  {label}
                </span>
              ))}
            </div>
            {Array.from({ length: month.getDay() }, (_, index) => (
              <span key={`blank-${index}`} />
            ))}
            {Array.from({ length: days }, (_, index) => {
              const key = `${monthKey}-${String(index + 1).padStart(2, "0")}`;
              const hasVisit = visits.some(
                (record) => dateKey(record.appointment!.startsAt) === key,
              );
              return (
                <button
                  key={key}
                  type="button"
                  aria-label={`${monthKey}-${String(index + 1).padStart(2, "0")}${hasVisit ? ", appointments scheduled" : ""}`}
                  aria-pressed={day === key}
                  onClick={() => setDay(day === key ? "" : key)}
                  className={`relative aspect-square rounded-lg text-sm ${day === key ? "bg-navy text-white" : "hover:bg-slate-100"}`}
                >
                  {index + 1}
                  {hasVisit && (
                    <span className="absolute bottom-1 left-1/2 size-1 -translate-x-1/2 rounded-full bg-brand" />
                  )}
                </button>
              );
            })}
          </div>
          <div className="mt-6 flex items-center justify-between border-t border-line pt-4 text-xs text-muted">
            <span>All appointment times are Central Time.</span>
            {day && (
              <button onClick={() => setDay("")} className="font-medium text-brand">
                Clear date
              </button>
            )}
          </div>
        </section>
        <section className="rounded-xl border border-line bg-white">
          <h2 className="border-b border-line px-6 py-5 text-lg">
            {day ? "Selected day" : "Appointments this month"}
          </h2>
          {visible.length ? (
            <div className="divide-y divide-line">
              {visible.map((record) => (
                <Link
                  key={record.id}
                  to={`${basePath}/${user.role === "technician" ? "jobs" : "requests"}/${record.id}`}
                  className="flex gap-4 p-6 hover:bg-slate-50"
                >
                  <div className="flex w-14 shrink-0 flex-col items-center justify-center rounded-lg bg-slate-100 py-3">
                    <span className="text-xs text-muted">
                      {new Intl.DateTimeFormat("en-US", {
                        timeZone: "America/Chicago",
                        month: "short",
                      }).format(new Date(record.appointment!.startsAt))}
                    </span>
                    <strong className="text-xl">
                      {dateKey(record.appointment!.startsAt).slice(-2)}
                    </strong>
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="text-xs font-medium text-brand">
                      {new Intl.DateTimeFormat("en-US", {
                        timeZone: "America/Chicago",
                        hour: "numeric",
                        minute: "2-digit",
                      }).format(new Date(record.appointment!.startsAt))}{" "}
                      CT · {record.appointment!.kind}
                    </span>
                    <h3 className="mt-1 text-base">{record.title}</h3>
                    <p className="mt-1 text-sm">
                      {record.address}, {record.city}
                    </p>
                    <p className="mt-1 text-xs">
                      {user.role === "customer"
                        ? `Technician: ${record.technician ?? "To be assigned"}`
                        : `Customer: ${record.customer}`}
                    </p>
                  </div>
                  <Icon name="chevron" className="mt-4 size-4 text-slate-400" />
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState
              title={data.preview ? "No visits on this date" : "No appointments to display"}
              description={
                data.preview
                  ? "Choose a marked date or another month to see scheduled visits."
                  : "Appointments will be shown here when scheduling is available."
              }
              icon="calendar"
            />
          )}
        </section>
      </div>
    </>
  );
}
