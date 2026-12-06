import { useEffect, useState } from "react";
import { api, errorMessage } from "@/services/auth";
import type { Appointment, Technician } from "@/types/assignments";
import { monthRange } from "@/utils/customerCalendar";

export function useStaffCalendar(month: string, technicianId: string) {
  const [retry, setRetry] = useState(0);
  const [pageLimit, setPageLimit] = useState(20);
  const [result, setResult] = useState<{
    key: string;
    visits?: Appointment[];
    partial?: boolean;
    error?: string;
  } | null>(null);
  const [technician, setTechnician] = useState<{
    id: string;
    name?: string;
    error?: string;
  } | null>(null);
  const key = `${month}:${technicianId}:${retry}:${pageLimit}`;
  useEffect(() => {
    let active = true;
    async function load() {
      const visits: Appointment[] = [];
      for (let page = 1; page <= pageLimit; page += 1) {
        const query = new URLSearchParams({
          ...monthRange(month),
          page: String(page),
          limit: "50",
        });
        if (technicianId) query.set("technicianId", technicianId);
        const data = await api<{ appointments: Appointment[]; hasMore: boolean }>(
          `/staff/appointments?${query}`,
        );
        if (!active) return;
        if (!Array.isArray(data.appointments)) throw new Error("Visits could not be loaded.");
        visits.push(...data.appointments);
        if (!data.hasMore || page === pageLimit) {
          setResult({ key, visits, partial: data.hasMore });
          return;
        }
      }
    }
    void load().catch((error) => {
      if (active) setResult({ key, error: errorMessage(error) });
    });
    return () => {
      active = false;
    };
  }, [month, technicianId, pageLimit, key]);
  useEffect(() => {
    if (!technicianId) return;
    let active = true;
    const query = new URLSearchParams({ technicianId, eligibleOnly: "false" });
    void api<{ technicians: Technician[] }>(`/staff/technicians?${query}`)
      .then((data) => {
        const row = data.technicians?.find((item) => item.id === technicianId);
        if (active)
          setTechnician({
            id: technicianId,
            name: row?.fullName,
            error: row ? undefined : "Technician details are unavailable.",
          });
      })
      .catch((error) => {
        if (active) setTechnician({ id: technicianId, error: errorMessage(error) });
      });
    return () => {
      active = false;
    };
  }, [technicianId, retry]);
  return {
    current: result?.key === key ? result : null,
    technician: technician?.id === technicianId ? technician : null,
    refresh: () => setRetry((value) => value + 1),
    loadMore: () => setPageLimit((value) => Math.min(value + 20, 10000)),
  };
}
