import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "../src/App";
import { describe, expect, it, vi } from "vitest";
import { CustomerRequestPage } from "../src/pages/customer/CustomerRequestPage";
import { CustomerEstimatePage } from "../src/pages/customer/CustomerEstimatePage";
import { CustomerAppointmentPage } from "../src/pages/customer/CustomerAppointmentPage";
import { CustomerTimeline } from "../src/components/customer/CustomerTimeline";
import { WorkDirectory } from "../src/components/work/WorkDirectory";
import { CustomerAppointmentsPage } from "../src/pages/customer/CustomerAppointmentsPage";
import { CustomerRequestFilters } from "../src/components/customer/CustomerRequestFilters";
import { CustomerLoadState } from "../src/components/customer/CustomerLoadState";
import { ToastProvider } from "../src/components/notifications/ToastProvider";
import { customerListState } from "../src/utils/customerListState";
import { inspectionToday } from "../src/utils/inspectionDate";
import { mount, response, estimate, session } from "./work.helpers";
import type {
  CustomerOverview,
  CustomerEstimate,
  CustomerAppointment,
  CustomerEvent,
} from "../src/types/customer";

const overview: CustomerOverview = {
  viewerId: "viewer",
  id: "request-1",
  reference: "AV-000123",
  status: "ready_for_repair",
  version: 4,
  priority: "normal",
  city: "San Antonio",
  createdAt: "2026-11-03T10:00:00Z",
  updatedAt: "2026-11-03T12:00:00Z",
  services: [
    {
      id: "item-1",
      name: "Electrical",
      inspectionRequired: false,
      assigned: true,
      workStarted: false,
      partsReady: true,
      completionStatus: null,
      customerDecision: null,
      customerNote: null,
      canStart: false,
      canReport: false,
    },
  ],
  assignments: [
    { id: "assignment-1", name: "Alex Technician", avatarUrl: null, services: ["Electrical"] },
  ],
  nextVisit: { id: "visit-1", inspectionDate: "2026-11-06", technicianName: "Alex Technician" },
  currentEstimate: { ...estimate, status: "accepted", parts: [] },
  completions: [],
};
const quote: CustomerEstimate = {
  viewerId: "viewer",
  requestId: overview.id,
  reference: overview.reference,
  version: 4,
  status: "awaiting_approval",
  currentEstimateId: estimate.id,
  services: [{ id: "item-1", name: "Electrical" }],
  estimate,
};
const appointment: CustomerAppointment = {
  viewerId: "viewer",
  id: "visit-1",
  requestId: overview.id,
  reference: overview.reference,
  status: "scheduled",
  assignmentStatus: "active",
  requestStatus: "ready_for_repair",
  inspectionDate: "2026-11-06",
  technician: {
    name: "Alex Technician",
    avatarUrl: "/avatar/alex.jpg",
    phone: "+15125550123",
    email: "alex@example.test",
  },
  services: [{ id: "item-1", name: "Electrical" }],
  address: {
    streetAddress: "123 Example St",
    city: "San Antonio",
    stateCode: "TX",
    postalCode: "78253",
    latitude: 29.4,
    longitude: -98.5,
  },
};
async function expand(title: string) {
  const summary = screen.getByText(title).closest("summary")!;
  const details = summary.parentElement as HTMLDetailsElement;
  details.open = true;
  fireEvent(details, new Event("toggle"));
}

describe("customer request overview", () => {
  it("loads current progress first and fetches original details and media only when expanded", async () => {
    const fetch = vi.fn(async (path: string) => {
      if (path.endsWith("/overview")) return response(overview);
      if (path.includes("/sections/details"))
        return response({
          description: "Original issue description",
          streetAddress: "123 Example St",
          city: "San Antonio",
          stateCode: "TX",
          postalCode: "78253",
          latitude: 29.4,
          longitude: -98.5,
        });
      if (path.includes("/sections/attachments"))
        return response({
          attachments: [
            {
              id: "file-1",
              filename: "issue.mp4",
              kind: "video",
              contentUrl: "/private/issue.mp4",
            },
          ],
        });
      if (path.includes("/sections/history")) return response({ events: [], nextBefore: null });
      throw new Error(`Unexpected fetch ${path}`);
    });
    vi.stubGlobal("fetch", fetch);
    mount("customer", <CustomerRequestPage id={overview.id} />);
    expect(
      await screen.findByRole("heading", { name: "Your services are ready for the next visit" }),
    ).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("Original issue description")).not.toBeInTheDocument();
    expect(document.querySelector("video")).toBeNull();
    await expand("Original request");
    expect(await screen.findByText("Original issue description")).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(3);
    await expand("Your uploaded photos and videos");
    expect(await screen.findByLabelText("issue.mp4")).toHaveAttribute("preload", "none");
    expect(fetch).toHaveBeenCalledTimes(4);
    const details = screen.getByText("Your uploaded photos and videos").closest("details")!;
    details.open = false;
    fireEvent(details, new Event("toggle"));
    await expand("Your uploaded photos and videos");
    expect(fetch).toHaveBeenCalledTimes(4);
    expect(fetch.mock.calls.some(([path]) => path.includes("/service-work/"))).toBe(false);
  });

  it("keeps the current stage visible when an optional section fails", async () => {
    const fetch = vi.fn(async (path: string) => {
      if (path.endsWith("/overview")) return response(overview);
      if (path.includes("/sections/history")) return response({ events: [], nextBefore: null });
      return response(
        {
          error: {
            code: "SERVICE_UNAVAILABLE",
            message: "Photos are temporarily unavailable.",
          },
        },
        503,
      );
    });
    vi.stubGlobal("fetch", fetch);
    mount("customer", <CustomerRequestPage id={overview.id} />);
    await screen.findByRole("heading", { name: "Your services are ready for the next visit" });
    await expand("Your uploaded photos and videos");
    expect(await screen.findByText("Photos are temporarily unavailable.")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Current service progress" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(4));
  });

  it("uses current server state instead of displaying earlier stages first", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(response({ ...overview, status: "completion_review" })),
    );
    mount("customer", <CustomerRequestPage id={overview.id} />);
    expect(
      await screen.findByRole("heading", { name: "Our team is reviewing the completed work" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Request details" })).not.toBeInTheDocument();
    expect(
      screen.queryByText("Your services are ready for the next visit"),
    ).not.toBeInTheDocument();
  });

  it("confirms selected parts through the narrow action endpoint with the latest request version", async () => {
    const initial = {
      ...overview,
      status: "awaiting_parts",
      currentEstimate: {
        ...overview.currentEstimate!,
        parts: [
          {
            id: "part-1",
            description: "New switch",
            quantity: 1,
            requestItemId: "item-1",
            ready: false,
          },
        ],
      },
    };
    const fetch = vi.fn(async (_path: string, options: RequestInit) =>
      options.method === "POST"
        ? response({
            overview: { ...overview, version: 5 },
            replayed: false,
            message: "Parts confirmed as ready.",
          })
        : response(initial),
    );
    vi.stubGlobal("fetch", fetch);
    mount("customer", <CustomerRequestPage id={overview.id} />);
    await screen.findByRole("heading", { name: "Are your parts ready?" });
    fireEvent.click(screen.getByRole("checkbox", { name: /New switch/ }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm selected parts are ready" }));
    expect(await screen.findByText("Parts confirmed as ready.")).toBeInTheDocument();
    const [path, options] = fetch.mock.calls.find(([, options]) => options.method === "POST")!;
    expect(path).toBe("/api/v1/customer/requests/request-1/actions");
    expect(options.headers).toMatchObject({ "X-CSRF-Token": "work-csrf" });
    expect(JSON.parse(String(options.body))).toMatchObject({
      expectedRequestVersion: 4,
      action: "parts_ready",
      partIds: ["part-1"],
    });
  });
});

describe("focused customer pages", () => {
  it("labels other versions accurately when viewing a replaced estimate", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        response({
          ...quote,
          currentEstimateId: "estimate-2",
          estimate: { ...estimate, status: "superseded" },
        }),
      ),
    );
    mount("customer", <CustomerEstimatePage id="estimate-1" />);
    expect(await screen.findByText("Other estimate versions")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View the latest estimate" })).toHaveAttribute(
      "href",
      "/customer/estimates/estimate-2",
    );
    expect(screen.queryByRole("button", { name: "Approve estimate" })).not.toBeInTheDocument();
  });

  it("retains a local retry after an optional-section error toast is dismissed", () => {
    const retry = vi.fn();
    mount(
      "customer",
      <ToastProvider>
        <CustomerLoadState error="Photos are temporarily unavailable." retry={retry} />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Dismiss error notification" }));
    expect(screen.queryByText("Photos are temporarily unavailable.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledOnce();
  });
  it.each(["estimates", "appointments"] as const)(
    "opens nested %s routes with the correct active navigation and global footer",
    async (section) => {
      const path =
        section === "estimates"
          ? "/customer/estimates/estimate-1"
          : "/customer/appointments/visit-1";
      const fetch = vi.fn(async (url: string) => {
        if (url.endsWith("/auth/me")) return response(session("customer"));
        if (url.includes("/notifications"))
          return response({
            userId: "viewer",
            notifications: [],
            unread: 0,
            asOf: overview.updatedAt,
            hasMore: false,
          });
        expect(url).toBe(`/api/v1${path}`);
        return response(section === "estimates" ? quote : appointment);
      });
      vi.stubGlobal("fetch", fetch);
      render(
        <MemoryRouter initialEntries={[path]}>
          <App />
        </MemoryRouter>,
      );
      await screen.findByRole("heading", {
        name: section === "estimates" ? "Your service estimate" : "Your service visit",
      });
      const navigation = screen.getByRole("navigation", { name: "Main navigation" });
      expect(
        within(navigation).getByRole("link", {
          name: section === "estimates" ? "Estimates" : "Appointments",
        }),
      ).toHaveAttribute("aria-current", "page");
      expect(
        within(screen.getByRole("contentinfo")).getByRole("heading", { name: "Explore" }),
      ).toBeInTheDocument();
      expect(
        fetch.mock.calls.filter(
          ([url]) => !url.includes("/auth/me") && !url.includes("/notifications"),
        ),
      ).toHaveLength(1);
    },
  );
  it("loads only the selected estimate and preserves the same action after an uncertain response", async () => {
    let attempts = 0;
    const fetch = vi.fn(async (path: string, options: RequestInit) => {
      if (options.method === "POST") {
        if (++attempts === 1) throw new TypeError("Connection lost after saving");
        return response({
          overview: { ...overview, version: 5 },
          replayed: true,
          message: "Estimate approved.",
        });
      }
      expect(path).toBe("/api/v1/customer/estimates/estimate-1");
      return response(
        attempts >= 2
          ? {
              ...quote,
              status: "ready_for_repair",
              version: 5,
              estimate: { ...estimate, status: "accepted", version: 3 },
            }
          : quote,
      );
    });
    vi.stubGlobal("fetch", fetch);
    mount("customer", <CustomerEstimatePage id="estimate-1" />);
    expect(await screen.findByRole("heading", { name: "Your service estimate" })).toHaveClass(
      "sr-only",
    );
    expect(
      screen.queryByText("Review the work, pricing and required parts below."),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to estimates" })).toHaveTextContent("Back");
    expect(screen.getByRole("heading", { name: "Electrical" })).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Original request")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: /I approve this scope of work/ }));
    fireEvent.click(screen.getByRole("button", { name: "Approve estimate" }));
    fireEvent.click(await screen.findByRole("button", { name: "Retry saved action" }));
    expect(await screen.findByText("Estimate approved.")).toBeInTheDocument();
    const posts = fetch.mock.calls.filter(([, options]) => options.method === "POST");
    expect(posts).toHaveLength(2);
    expect(posts[1][1].body).toBe(posts[0][1].body);
    expect(posts[0][0]).toBe("/api/v1/customer/requests/request-1/actions");
    expect(JSON.parse(String(posts[0][1].body))).toMatchObject({
      expectedRequestVersion: 4,
      expectedVersion: 2,
    });
  });

  it("opens the selected visit without fetching estimates, reports or the full request", async () => {
    const fetch = vi.fn().mockResolvedValue(response(appointment));
    vi.stubGlobal("fetch", fetch);
    mount("customer", <CustomerAppointmentPage id="visit-1" />);
    expect(await screen.findByRole("heading", { name: "Your service visit" })).toHaveClass(
      "sr-only",
    );
    expect(screen.queryByText(`Service request ${appointment.reference}`)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to appointments" })).toHaveTextContent("Back");
    expect(screen.getByRole("link", { name: /Call technician/ })).toHaveAttribute(
      "href",
      "tel:+15125550123",
    );
    expect(screen.getByRole("link", { name: /Email technician/ })).toHaveAttribute(
      "href",
      "mailto:alex@example.test",
    );
    expect(screen.getByText("Alex Technician")).toBeInTheDocument();
    expect(screen.getByText(/123 Example St/)).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toBe("/api/v1/customer/appointments/visit-1");
    expect(
      screen.queryByRole("button", { name: /Reschedule|Cancel visit/ }),
    ).not.toBeInTheDocument();
  });

  it("handles missing technician contact details without inventing links", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        response({
          ...appointment,
          technician: { ...appointment.technician, phone: null, email: "" },
        }),
      ),
    );
    mount("customer", <CustomerAppointmentPage id="visit-1" />);
    expect(await screen.findByText("Phone number not provided.")).toBeInTheDocument();
    expect(screen.getByText("Email address not provided.")).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /Call technician|Email technician/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Ask our team/ })).toHaveAttribute("href", "/contact");
  });

  it("links estimate rows to the selected estimate, not the request overview", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        response({
          estimates: [
            {
              id: "estimate-1",
              requestId: overview.id,
              reference: overview.reference,
              revision: 1,
              status: "accepted",
              totalCents: 25000,
              services: ["Electrical", "HVAC"],
            },
          ],
          hasMore: false,
        }),
      ),
    );
    mount("customer", <WorkDirectory role="customer" kind="estimates" />);
    expect(await screen.findByRole("link", { name: "View estimate" })).toHaveAttribute(
      "href",
      "/customer/estimates/estimate-1",
    );
    expect(screen.getByText("Electrical & HVAC")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Estimates" })).toHaveClass("sr-only");
    expect(screen.getByRole("table", { name: "Service estimates" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Previous" })).not.toBeInTheDocument();
  });

  it("highlights estimates awaiting approval and keeps list review actions read-only", async () => {
    const fetch = vi.fn().mockResolvedValue(
      response({
        estimates: [
          {
            id: "estimate-review",
            requestId: overview.id,
            reference: overview.reference,
            revision: 2,
            status: "sent",
            totalCents: 25000,
            services: ["Electrical"],
            sentAt: "2026-11-05T18:00:00Z",
          },
        ],
        hasMore: false,
      }),
    );
    vi.stubGlobal("fetch", fetch);
    mount("customer", <WorkDirectory role="customer" kind="estimates" />);
    expect(await screen.findByRole("link", { name: "Review estimate" })).toHaveAttribute(
      "href",
      "/customer/estimates/estimate-review",
    );
    expect(screen.getByText("Awaiting your approval")).toBeInTheDocument();
    expect(screen.getByText("Electrical")).toBeInTheDocument();
    expect(screen.getByText("Sent Nov 5, 2026")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve estimate" })).not.toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("links an appointment to its visit and ignores another technician's query scope", async () => {
    const fetch = vi.fn().mockResolvedValue(
      response({
        appointments: [
          {
            id: "visit-1",
            requestId: overview.id,
            reference: overview.reference,
            city: "San Antonio",
            technicianName: "Alex Technician",
            inspectionDate: "2026-11-06",
            status: "scheduled",
          },
        ],
        hasMore: false,
      }),
    );
    vi.stubGlobal("fetch", fetch);
    mount("customer", <CustomerAppointmentsPage />, "/customer/appointments?month=2026-11");
    expect(
      await within(screen.getByRole("complementary", { name: "Selected date visits" })).findByRole(
        "link",
        { name: /View appointment/ },
      ),
    ).toHaveAttribute("href", "/customer/appointments/visit-1");
    expect(fetch.mock.calls[0][0]).not.toContain("technicianId");
  });
});

describe("customer timeline and filters", () => {
  it("shows each actor, their role, picture or initials, and Central Time with older updates on demand", async () => {
    const event = (
      id: string,
      type: string,
      name: string,
      role: string,
      avatarUrl: string | null,
    ): CustomerEvent => ({
      id,
      version: Number(id),
      type,
      status: "under_review",
      createdAt: "2026-11-03T16:00:00Z",
      reportKind: null,
      actor: { name, role, avatarUrl, isYou: role === "customer" },
    });
    const first = [
      event("3", "estimate_approved", "Bidur Siwakoti", "customer", null),
      event("2", "review_started", "Maya Staff", "staff", "/avatar/maya.jpg"),
    ];
    const fetch = vi.fn(async (path: string) =>
      response(
        path.includes("before=2")
          ? {
              events: [event("1", "inspection_submitted", "Alex Technician", "technician", null)],
              nextBefore: null,
            }
          : { events: first, nextBefore: 2 },
      ),
    );
    vi.stubGlobal("fetch", fetch);
    mount("customer", <CustomerTimeline requestId={overview.id} />);
    await screen.findByText(/Bidur Siwakoti/);
    expect(screen.getByText(/Maya Staff/)).toBeInTheDocument();
    expect(screen.getByText(/Bidur Siwakoti/)).toHaveTextContent("(you)");
    expect(screen.queryByText("MS")).not.toBeInTheDocument();
    expect(document.querySelector('img[src="/avatar/maya.jpg"]')).not.toBeNull();
    expect(screen.getByText("BS")).toBeInTheDocument();
    expect(screen.getAllByText(/Nov 3, 2026.*CT/)).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Show older updates" }));
    expect(await screen.findByText(/Alex Technician/)).toBeInTheDocument();
    expect(screen.getByText(/Bidur Siwakoti/)).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("keeps optional filters collapsed and provides a usable search input", () => {
    mount(
      "customer",
      <CustomerRequestFilters params={new URLSearchParams()} filter={vi.fn()} clear={vi.fn()} />,
    );
    expect(screen.getByPlaceholderText("Search requests or services")).toBeInTheDocument();
    expect(screen.getByText("Filters").closest("details")).not.toHaveAttribute("open");
    expect(
      screen.getByRole("combobox", { name: "Filter request status", hidden: true }),
    ).toBeInTheDocument();
  });

  it("clears remembered list positions when the signed-in account changes", () => {
    customerListState("one", "/customer/requests?status=closed", {
      scroll: 800,
      cursors: ["first"],
    });
    expect(customerListState("one", "/customer/requests?status=closed")?.scroll).toBe(800);
    expect(customerListState("two", "/customer/requests?status=closed")).toBeUndefined();
    expect(customerListState("one", "/customer/requests?status=closed")).toBeUndefined();
  });
});
