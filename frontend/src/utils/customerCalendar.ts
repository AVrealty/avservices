import { inspectionToday } from "./inspectionDate";

export function calendarMonth(value?: string | null) {
  return value && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(value)
    ? value
    : inspectionToday().slice(0, 7);
}
export function monthRange(month: string) {
  const [year, number] = month.split("-").map(Number);
  const last = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
}
export function shiftCalendarMonth(month: string, direction: number) {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + direction, 1)).toISOString().slice(0, 7);
}
export function calendarDays(month: string) {
  const { from, to } = monthRange(month);
  const firstWeekday = new Date(`${from}T12:00:00Z`).getUTCDay();
  const lastDay = Number(to.slice(-2));
  return Array.from({ length: Math.ceil((firstWeekday + lastDay) / 7) * 7 }, (_, index) => {
    const number = index - firstWeekday + 1;
    return number > 0 && number <= lastDay ? `${month}-${String(number).padStart(2, "0")}` : null;
  });
}
export function visitState(visit: {
  status: string;
  assignmentStatus?: string;
  requestStatus?: string;
  inspectionDate?: string;
  reportStatus?: string | null;
}) {
  if (visit.status === "cancelled") return "Cancelled";
  if (visit.reportStatus === "accepted" || visit.reportStatus === "submitted")
    return "Visit completed";
  if (visit.assignmentStatus === "ended") return "Assignment ended";
  if (visit.requestStatus === "closed") return "Completed request";
  if (visit.inspectionDate && visit.inspectionDate < inspectionToday()) {
    if (
      visit.requestStatus &&
      !["submitted", "under_review", "assigned", "inspection_scheduled"].includes(
        visit.requestStatus,
      )
    ) {
      return "Visit completed";
    }
    return "Missed visit";
  }
  return "Scheduled";
}
export function visitColor(state: string) {
  if (state === "Scheduled") return "border-blue-200 bg-blue-50 text-blue-950";
  if (state === "Visit completed" || state === "Completed request")
    return "border-green-200 bg-green-50 text-green-900";
  if (state === "Cancelled") return "border-red-200 bg-red-50 text-red-900";
  if (state === "Missed visit") return "border-amber-200 bg-amber-50 text-amber-900";
  return "border-slate-200 bg-slate-100 text-slate-600";
}
