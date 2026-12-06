import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CustomerRequestsPage } from "../src/pages/customer/CustomerRequestsPage";
import { mount, response } from "./work.helpers";
import type { SavedRequestSummary } from "../src/types/requests";

const requests: SavedRequestSummary[] = [
  {
    id: "electrical",
    reference: "AV-000003",
    city: "San Antonio",
    status: "completion_review",
    priority: "high",
    version: 3,
    createdAt: "2026-11-05T12:00:00Z",
    itemCount: 2,
    services: [
      { id: "one", categoryId: "electrical", categoryName: "Electrical" },
      { id: "two", categoryId: "hvac", categoryName: "Heating & Cooling" },
    ],
  },
  {
    id: "plumbing",
    reference: "AV-000001",
    city: "San Antonio",
    status: "inspection_scheduled",
    priority: "normal",
    version: 2,
    createdAt: "2026-11-03T12:00:00Z",
    itemCount: 1,
    services: [{ id: "three", categoryId: "plumbing", categoryName: "Plumbing" }],
    nextVisit: { id: "visit-1", inspectionDate: "2026-11-07" },
  },
  {
    id: "lawn",
    reference: "AV-000002",
    city: "San Antonio",
    status: "closed",
    priority: "normal",
    version: 4,
    createdAt: "2026-11-04T12:00:00Z",
    itemCount: 1,
    services: [{ id: "four", categoryId: "landscaping", categoryName: "Landscaping & Lawn" }],
  },
];
const counts = {
  total: 3,
  submitted: 0,
  underReview: 0,
  highPriority: 1,
  reviewing: 1,
  completed: 1,
  scheduled: 1,
  nextVisit: {
    id: "visit-1",
    requestId: "plumbing",
    inspectionDate: "2026-11-07",
    services: ["Plumbing"],
  },
};

describe("customer requests overview", () => {
  it("recovers stats and next-visit data with the trailing refresh icon without a retry link", async () => {
    let summaries = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (!url.endsWith("request-summary")) return response({ requests: [], nextCursor: null });
        summaries++;
        return summaries === 1
          ? response(
              {
                error: {
                  code: "SERVICE_UNAVAILABLE",
                  message: "The overview could not be loaded.",
                },
              },
              503,
            )
          : response(counts);
      }),
    );
    mount("customer", <CustomerRequestsPage />);
    expect(await screen.findByText("Your next visit could not be loaded.")).toBeInTheDocument();
    expect(screen.queryByText("Retry request overview")).not.toBeInTheDocument();
    const region = screen.getByRole("region", { name: "Request overview" });
    const refresh = within(region).getByRole("button", { name: "Refresh request overview" });
    expect(region.lastElementChild).toBe(refresh);
    fireEvent.click(refresh);
    expect(await screen.findByRole("link", { name: "Appointment details" })).toHaveAttribute(
      "href",
      "/customer/appointments/visit-1",
    );
    expect(within(region).getByText("3")).toBeInTheDocument();
    expect(screen.queryByText("Your next visit could not be loaded.")).not.toBeInTheDocument();
    expect(summaries).toBe(2);
  });
  it("shows account-wide counts, service cards, real visit dates and support navigation", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        response(url.endsWith("request-summary") ? counts : { requests, nextCursor: null }),
      ),
    );
    mount("customer", <CustomerRequestsPage />);
    expect(await screen.findByText("AV-000003 · San Antonio · 2 services")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "My requests" })).toHaveClass("sr-only");
    expect(screen.queryByText("Home care")).not.toBeInTheDocument();
    expect(
      screen.queryByText("Track your home services, from first visit to final fix."),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Request a service" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "All requests 3" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "Active 2" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Appointment details/ })).toHaveAttribute(
      "href",
      "/customer/appointments/visit-1",
    );
    expect(screen.getByRole("link", { name: /Contact support/ })).toHaveAttribute(
      "href",
      "/contact",
    );
    expect(screen.getByRole("list", { name: "Request stage: Review" })).toBeInTheDocument();
    expect(screen.getByText("All work completed.")).toBeInTheDocument();
    expect(
      within(screen.getByRole("region", { name: "Request overview" })).getByText("3"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/10:00 AM/)).not.toBeInTheDocument();
  });

  it("sends tab, search and ordering changes to the server and preserves filter URLs", async () => {
    const fetch = vi.fn(async (url: string) =>
      response(url.endsWith("request-summary") ? counts : { requests, nextCursor: null }),
    );
    vi.stubGlobal("fetch", fetch);
    mount("customer", <CustomerRequestsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Active 2" }));
    await waitFor(() =>
      expect(fetch.mock.calls.some(([url]) => url.includes("group=active"))).toBe(true),
    );
    const input = screen.getByRole("textbox", { name: "Search requests or services" });
    fireEvent.change(input, { target: { value: "Plumbing" } });
    fireEvent.submit(input.closest("form")!);
    await waitFor(() =>
      expect(
        fetch.mock.calls.some(
          ([url]) => url.includes("q=Plumbing") && url.includes("group=active"),
        ),
      ).toBe(true),
    );
    fireEvent.change(screen.getByRole("combobox", { name: "Sort requests" }), {
      target: { value: "oldest" },
    });
    await waitFor(() =>
      expect(
        fetch.mock.calls.some(([url]) => url.includes("sort=oldest") && url.includes("q=Plumbing")),
      ).toBe(true),
    );
  });

  it("shows empty states without inventing counts or appointments", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        response(
          url.endsWith("request-summary")
            ? { ...counts, total: 0, completed: 0, scheduled: 0, reviewing: 0, nextVisit: null }
            : { requests: [], nextCursor: null },
        ),
      ),
    );
    mount("customer", <CustomerRequestsPage />);
    expect(await screen.findByText("No requests found")).toBeInTheDocument();
    expect(screen.getByText(/No upcoming visits scheduled/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Appointment details/ })).not.toBeInTheDocument();
  });
});
