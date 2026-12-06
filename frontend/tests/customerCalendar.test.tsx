import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CustomerAppointmentsPage } from "../src/pages/customer/CustomerAppointmentsPage";
import { calendarDays, monthRange, shiftCalendarMonth } from "../src/utils/customerCalendar";
import { inspectionToday } from "../src/utils/inspectionDate";
import type { Appointment } from "../src/types/assignments";
import { mount, response } from "./work.helpers";

function visit(id: string, date: string, technicianName: string, services: string[]): Appointment {
  return {
    id,
    inspectionDate: date,
    technicianName,
    services,
    assignmentId: `assignment-${id}`,
    assignmentStatus: "active",
    requestId: `request-${id}`,
    reference: "AV-000123",
    city: "San Antonio",
    status: "scheduled",
    version: 1,
    requestVersion: 2,
  };
}
const plumbing = visit("plumbing", "2026-11-07", "Alex Technician", ["Plumbing"]);
const electrical = visit("electrical", "2026-11-07", "Jordan Technician", ["Electrical", "HVAC"]);
const later = visit("later", "2026-11-20", "Sam Technician", ["Handyman"]);

describe("customer appointment calendar", () => {
  it("loads every technician calendar page and links calendar and day details to jobs", async () => {
    const fetch = vi.fn(async (url: string) => {
      const page = new URL(url, "http://localhost").searchParams.get("page");
      return response({
        appointments: page === "1" ? [plumbing] : [electrical],
        hasMore: page === "1",
      });
    });
    vi.stubGlobal("fetch", fetch);
    mount(
      "technician",
      <CustomerAppointmentsPage role="technician" />,
      "/technician/schedule?month=2026-11&date=2026-11-07&technicianId=other",
    );
    const day = await screen.findByRole("button", { name: "Nov 7, 2026, 2 visits" });
    fireEvent.click(day);
    expect(screen.getByRole("button", { name: /Select request: Electrical/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Select request: Plumbing/ }));
    expect(screen.getByRole("link", { name: "View request in detail" })).toHaveAttribute(
      "href",
      "/technician/jobs/request-plumbing",
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const calendarCalls = fetch.mock.calls.filter(([url]) => url.includes("/appointments?"));
    expect(calendarCalls).toHaveLength(2);
    for (const [url] of calendarCalls) {
      expect(url).toContain("/technician/appointments?");
      expect(url).not.toContain("technicianId");
    }
  });
  it("marks multiple visits with services and technician names and opens their day details", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        response({
          appointments: [plumbing, electrical, { ...later, status: "cancelled" }],
          hasMore: false,
        }),
      ),
    );
    mount("customer", <CustomerAppointmentsPage />, "/customer/appointments?month=2026-11");
    const calendar = await screen.findByRole("table", { name: "Appointment calendar" });
    const markedDate = screen.getByRole("button", { name: "Nov 7, 2026, 2 visits" });
    expect(within(markedDate).getByText("2")).toBeInTheDocument();
    fireEvent.mouseEnter(markedDate.closest("td")!);
    const popup = within(screen.getByRole("dialog", { name: "Visits on Nov 7, 2026" }));
    expect(popup.getByText("Plumbing")).toBeInTheDocument();
    expect(popup.getByText("Alex Technician")).toBeInTheDocument();
    expect(popup.getByText("Jordan Technician")).toBeInTheDocument();
    expect(calendar.querySelectorAll("td a")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Nov 7, 2026, 2 visits" }));
    const day = within(screen.getByRole("complementary", { name: "Selected date visits" }));
    expect(day.getByText("Alex Technician")).toBeInTheDocument();
    expect(day.getByText("Jordan Technician")).toBeInTheDocument();
    expect(day.getByText("Electrical & HVAC")).toBeInTheDocument();
    expect(day.getAllByRole("link", { name: "View appointment" })).toHaveLength(2);
    act(() => markedDate.focus());
    fireEvent.mouseEnter(
      screen.getByRole("button", { name: "Nov 20, 2026, 1 visit" }).closest("td")!,
    );
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(within(screen.getByRole("dialog")).getByText("Sam Technician")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Nov 20, 2026, 1 visit" }));
    expect(day.getByText("Cancelled")).toBeInTheDocument();
    expect(day.getByText("Sam Technician")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel visit" })).not.toBeInTheDocument();
  });

  it("keeps the popup open while moving the pointer into it and dismisses after leaving", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(response({ appointments: [plumbing], hasMore: false })),
    );
    mount("customer", <CustomerAppointmentsPage />, "/customer/appointments?month=2026-11");
    const trigger = await screen.findByRole("button", { name: "Nov 7, 2026, 1 visit" });
    vi.useFakeTimers();
    try {
      const cell = trigger.closest("td")!;
      fireEvent.mouseEnter(cell);
      const popup = screen.getByRole("dialog");
      fireEvent.mouseLeave(cell);
      fireEvent.mouseEnter(popup);
      act(() => vi.advanceTimersByTime(200));
      expect(screen.getByRole("dialog")).toBeInTheDocument();
      fireEvent.mouseLeave(popup);
      act(() => vi.advanceTimersByTime(160));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps four visits in one compact stack and exposes all of them on hover, focus or tap", async () => {
    const fourth = visit("fourth", "2026-11-07", "Taylor Technician", ["Painting"]);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        response({
          appointments: [plumbing, electrical, { ...later, inspectionDate: "2026-11-07" }, fourth],
          hasMore: false,
        }),
      ),
    );
    mount("customer", <CustomerAppointmentsPage />, "/customer/appointments?month=2026-11");
    const calendar = await screen.findByRole("table", { name: "Appointment calendar" });
    const trigger = screen.getByRole("button", { name: "Nov 7, 2026, 4 visits" });
    expect(within(trigger).getByText("4")).toBeInTheDocument();
    expect(within(calendar).getByText("+3 more")).toBeInTheDocument();
    expect(calendar.querySelectorAll("td a")).toHaveLength(1);
    fireEvent.mouseEnter(trigger.closest("td")!);
    let popup = screen.getByRole("dialog", { name: "Visits on Nov 7, 2026" });
    expect(within(popup).getAllByRole("link")).toHaveLength(4);
    expect(within(popup).getByText("Taylor Technician")).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    act(() => trigger.focus());
    popup = screen.getByRole("dialog", { name: "Visits on Nov 7, 2026" });
    act(() => within(popup).getAllByRole("link")[0].focus());
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    fireEvent.click(trigger);
    expect(within(screen.getByRole("dialog")).getAllByRole("link")).toHaveLength(4);
    fireEvent.click(screen.getByRole("button", { name: "Close visit popup" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(trigger);
    fireEvent(window, new Event("resize"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("loads subsequent API pages so the full month's visits are marked", async () => {
    const fetch = vi.fn(async (url: string) =>
      response(
        new URL(url, "http://localhost").searchParams.get("page") === "1"
          ? { appointments: [plumbing], hasMore: true }
          : { appointments: [later], hasMore: false },
      ),
    );
    vi.stubGlobal("fetch", fetch);
    mount(
      "customer",
      <CustomerAppointmentsPage />,
      "/customer/appointments?month=2026-11&technicianId=someone-else",
    );
    expect(
      await screen.findByRole("button", { name: "Nov 20, 2026, 1 visit" }),
    ).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(2);
    for (const [url] of fetch.mock.calls) {
      const params = new URL(url, "http://localhost").searchParams;
      expect(params.get("from")).toBe("2026-11-01");
      expect(params.get("to")).toBe("2026-11-30");
      expect(params.get("limit")).toBe("50");
      expect(params.has("technicianId")).toBe(false);
    }
  });

  it("navigates December and January correctly and selects today's date", async () => {
    const fetch = vi.fn().mockResolvedValue(response({ appointments: [], hasMore: false }));
    vi.stubGlobal("fetch", fetch);
    mount("customer", <CustomerAppointmentsPage />, "/customer/appointments?month=2026-12");
    await screen.findByRole("table");
    fireEvent.click(screen.getByRole("button", { name: "Next month" }));
    expect(screen.getByRole("heading", { name: "January 2027" })).toBeInTheDocument();
    await waitFor(() =>
      expect(
        fetch.mock.calls.some(
          ([url]) =>
            String(url).includes("from=2027-01-01") && String(url).includes("to=2027-01-31"),
        ),
      ).toBe(true),
    );
    fireEvent.click(screen.getByRole("button", { name: "Previous month" }));
    expect(screen.getByRole("heading", { name: "December 2026" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    const today = inspectionToday();
    await screen.findByRole("table");
    const markedToday = document.querySelector('button[aria-current="date"]');
    expect(markedToday).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Choose month")).toHaveValue(today.slice(0, 7));
    fireEvent.change(screen.getByLabelText("Choose month"), { target: { value: "2028-02" } });
    expect(screen.getByRole("heading", { name: "February 2028" })).toBeInTheDocument();
    await waitFor(() =>
      expect(fetch.mock.calls.some(([url]) => String(url).includes("to=2028-02-29"))).toBe(true),
    );
  });

  it("shows an empty calendar and a clear empty selected day", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(response({ appointments: [], hasMore: false })),
    );
    mount("customer", <CustomerAppointmentsPage />, "/customer/appointments?month=2026-11");
    expect(await screen.findByRole("table", { name: "Appointment calendar" })).toBeInTheDocument();
    expect(screen.getByText("No visits are scheduled this month.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Nov 15, 2026, 0 visits" }));
    expect(screen.getByText(/No visits on this date/)).toBeInTheDocument();
  });

  it("does not show a partial calendar when a later page fails and supports retry", async () => {
    let failed = true;
    const fetch = vi.fn(async (url: string) => {
      if (new URL(url, "http://localhost").searchParams.get("page") === "1")
        return response({ appointments: [plumbing], hasMore: true });
      return failed
        ? response({ error: { code: "SERVICE_UNAVAILABLE", message: "Visits unavailable." } }, 503)
        : response({ appointments: [later], hasMore: false });
    });
    vi.stubGlobal("fetch", fetch);
    mount("customer", <CustomerAppointmentsPage />, "/customer/appointments?month=2026-11");
    expect(await screen.findByText("Visits unavailable.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    failed = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByRole("button", { name: "Nov 20, 2026, 1 visit" }),
    ).toBeInTheDocument();
  });

  it("ignores a late response for a month the customer has already left", async () => {
    let resolveNovember!: (value: Response) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url.includes("from=2026-11-01")
          ? new Promise<Response>((resolve) => {
              resolveNovember = resolve;
            })
          : response({ appointments: [], hasMore: false }),
      ),
    );
    mount("customer", <CustomerAppointmentsPage />, "/customer/appointments?month=2026-11");
    fireEvent.click(screen.getByRole("button", { name: "Next month" }));
    await screen.findByRole("table");
    await act(async () => resolveNovember(response({ appointments: [plumbing], hasMore: false })));
    expect(screen.getByRole("heading", { name: "December 2026" })).toBeInTheDocument();
    expect(screen.queryByText("Alex Technician")).not.toBeInTheDocument();
  });

  it("aligns leap days with the correct weekday and handles year boundaries", () => {
    expect(monthRange("2028-02").to).toBe("2028-02-29");
    expect(calendarDays("2028-02").filter(Boolean)).toHaveLength(29);
    expect(calendarDays("2028-02").indexOf("2028-02-29") % 7).toBe(2);
    expect(shiftCalendarMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftCalendarMonth("2027-01", -1)).toBe("2026-12");
  });

  it("defaults to today's date in the right-side card even when visits exist on earlier dates", async () => {
    const pastVisit = visit("past", "2026-11-03", "Past Technician", ["Plumbing"]);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(response({ appointments: [pastVisit], hasMore: false })),
    );
    mount("customer", <CustomerAppointmentsPage />, "/customer/appointments?month=2026-11");
    await screen.findByRole("table", { name: "Appointment calendar" });
    const day = within(screen.getByRole("complementary", { name: "Selected date visits" }));
    const today = inspectionToday();
    if (today === "2026-11-07") {
      expect(day.getByText("Nov 7, 2026")).toBeInTheDocument();
      expect(day.getByText(/0 visits · Today/)).toBeInTheDocument();
      expect(
        day.getByText("No visits scheduled for today. Select a marked day to see scheduled services."),
      ).toBeInTheDocument();
      expect(day.queryByText("Past Technician")).not.toBeInTheDocument();
    }
  });

  it("defaults to today's date and shows today's visits in the right-side card", async () => {
    const today = inspectionToday();
    const todayVisit = visit("today-visit", today, "Today Technician", ["Electrical"]);
    const pastVisit = visit("past-visit", "2026-11-01", "Past Technician", ["Plumbing"]);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(response({ appointments: [pastVisit, todayVisit], hasMore: false })),
    );
    mount(
      "customer",
      <CustomerAppointmentsPage />,
      `/customer/appointments?month=${today.slice(0, 7)}`,
    );
    await screen.findByRole("table", { name: "Appointment calendar" });
    const day = within(screen.getByRole("complementary", { name: "Selected date visits" }));
    expect(day.getByText("Today Technician")).toBeInTheDocument();
    expect(day.getByText("Electrical")).toBeInTheDocument();
    expect(day.getByText(/1 visit · Today/)).toBeInTheDocument();
    expect(day.queryByText("Past Technician")).not.toBeInTheDocument();
  });
});
