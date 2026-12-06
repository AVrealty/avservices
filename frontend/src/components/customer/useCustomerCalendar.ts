import { useContext, useEffect, useState } from "react";
import { DashboardSessionContext } from "@/components/dashboard/dashboardSessionContext";
import { api, errorMessage } from "@/services/auth";
import type { Appointment } from "@/types/assignments";
import { monthRange } from "@/utils/customerCalendar";

export function useCustomerCalendar(month: string, role: "customer" | "technician" = "customer") {
  const viewer = useContext(DashboardSessionContext)?.session.user.id;
  const [retry, setRetry] = useState(0);
  const key = `${viewer}:${role}:${month}:${retry}`;
  const [result, setResult] = useState<{
    key: string;
    appointments?: Appointment[];
    error?: string;
  } | null>(null);
  useEffect(() => {
    let active = true;
    async function load() {
      const visits = new Map<string, Appointment>();
      const { from, to } = monthRange(month);
      // Read every bounded API page so later dates never silently disappear from the calendar.
      for (let page = 1; page <= 100; page++) {
        const query = new URLSearchParams({ from, to, page: String(page), limit: "50" });
        const data = await api<{ appointments: Appointment[]; hasMore: boolean }>(
          `/${role}/appointments?${query}`,
        );
        if (!active) return;
        if (!Array.isArray(data.appointments) || typeof data.hasMore !== "boolean")
          throw new Error("Your appointment calendar could not be loaded.");
        for (const visit of data.appointments)
          if (visit.inspectionDate >= from && visit.inspectionDate <= to)
            visits.set(visit.id, visit);
        if (!data.hasMore) {
          setResult({
            key,
            appointments: [...visits.values()].sort(
              (a, b) =>
                a.inspectionDate.localeCompare(b.inspectionDate) || a.id.localeCompare(b.id),
            ),
          });
          return;
        }
      }
      throw new Error("There are too many visits to display this month. Please contact our team.");
    }
    load().catch((error) => {
      if (active) setResult({ key, error: errorMessage(error) });
    });
    return () => {
      active = false;
    };
  }, [key, month, role]);
  const current = result?.key === key ? result : null;
  return {
    appointments: current?.appointments,
    error: current?.error,
    reload: () => setRetry((value) => value + 1),
  };
}
