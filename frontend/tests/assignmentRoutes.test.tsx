import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import App from "../src/App";
import type { Role } from "../src/services/auth";

const visit = {
  id: "visit-1",
  assignmentId: "group-1",
  assignmentStatus: "active",
  requestId: "request-1",
  reference: "AV-000123",
  city: "San Antonio",
  technicianName: "Alex Technician",
  inspectionDate: "2027-01-04",
  status: "scheduled",
  version: 3,
  requestVersion: 5,
};
function response(body: unknown) {
  return { ok: true, status: 200, json: async () => body } as Response;
}
function session(role: Role) {
  const user = {
    id: "viewer",
    fullName: "Bidur Siwakoti",
    email: "bidur@example.test",
    phone: null,
    avatarUrl: null,
    role,
    emailVerified: true,
    technicianStatus: "verified",
  };
  const fetch = vi.fn(async (path: string, options: RequestInit) => {
    if (options.method === "POST")
      return response({ request: { id: "request-1" }, message: "Visit cancelled." });
    if (path.includes("/appointments?")) return response({ appointments: [visit], hasMore: false });
    if (path.includes("/technicians?"))
      return response({
        technicians: [
          {
            id: "technician-1",
            fullName: visit.technicianName,
            avatarUrl: null,
            accountStatus: "active",
            verificationStatus: "verified",
            eligible: true,
            activeAssignments: 2,
            upcomingVisits: 1,
          },
        ],
        hasMore: false,
      });
    if (path.includes("/admin/assignments?"))
      return response({
        assignments: [
          {
            id: "group-1",
            requestId: visit.requestId,
            reference: visit.reference,
            city: visit.city,
            status: "active",
            version: 1,
            createdAt: "2026-11-03T10:00:00Z",
            endedAt: null,
            technician: { fullName: visit.technicianName, avatarUrl: null },
            services: [{ id: "item-1", categoryName: "Electrical", releasedAt: null }],
            appointments: [visit],
          },
        ],
        hasMore: false,
      });
    if (path.endsWith("/technician/job-summary"))
      return response({ total: 1, highPriority: 1, upcomingVisits: 1 });
    if (path.includes("/technician/jobs"))
      return response({
        requests: [
          {
            id: visit.requestId,
            reference: visit.reference,
            status: "inspection_scheduled",
            priority: "high",
            city: visit.city,
            createdAt: "2026-11-03T10:00:00Z",
            version: 5,
            itemCount: 1,
            services: [{ categoryId: "electrical", categoryName: "Electrical" }],
            nextVisit: { inspectionDate: visit.inspectionDate },
          },
        ],
        nextCursor: null,
      });
    return response({
      user,
      csrfToken: "csrf-token",
      dashboardPath: `/${role}/dashboard`,
      message: "",
    });
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}
function open(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}
describe("live assignment workspace routes", () => {
  it("redirects the old technician overview to assigned jobs without dashboard or count requests", async () => {
    const fetch = session("technician");
    open("/technician/dashboard");
    expect(await screen.findByRole("link", { name: /AV-000123/ })).toHaveAttribute(
      "href",
      "/technician/jobs/request-1",
    );
    expect(screen.getByRole("heading", { name: "Assigned jobs" })).toBeInTheDocument();
    expect(
      screen.queryByRole("navigation", { name: "Workspace navigation" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Assigned work overview")).not.toBeInTheDocument();
    expect(screen.getByText(/Jan 4, 2027/)).toBeInTheDocument();
    expect(
      fetch.mock.calls.some(
        ([path]) =>
          path.endsWith("/technician/job-summary") || path.endsWith("/technician/dashboard"),
      ),
    ).toBe(false);
    expect(fetch.mock.calls.some(([path]) => path.includes("/staff/"))).toBe(false);
    expect(
      screen.queryByRole("button", { name: /Assign technician|Schedule inspection|Complete job/ }),
    ).not.toBeInTheDocument();
  });
  it.each(["customer", "technician"] as const)(
    "opens a read-only %s calendar without an arbitrary technician scope",
    async (role) => {
      const fetch = session(role);
      open(
        `/${role}/${role === "customer" ? "appointments" : "schedule"}?technicianId=someone-else&month=2027-01`,
      );
      if (role === "customer")
        expect(
          await screen.findByRole("link", {
            name: "View appointment",
          }),
        ).toHaveAttribute("href", "/customer/appointments/visit-1");
      else
        expect(await screen.findByRole("link", { name: "View request in detail" })).toHaveAttribute(
          "href",
          "/technician/jobs/request-1",
        );
      expect(screen.queryByRole("button", { name: "Cancel visit" })).not.toBeInTheDocument();
      const [path] = fetch.mock.calls.find(([path]) => path.includes("/appointments?"))!;
      expect(new URL(path, "http://localhost").searchParams.has("technicianId")).toBe(false);
    },
  );
  it("lets staff confirm a calendar cancellation with current versions and CSRF", async () => {
    const fetch = session("staff");
    open("/staff/calendar");
    fireEvent.click(await screen.findByRole("button", { name: "Cancel visit" }));
    expect(fetch.mock.calls.some(([, options]) => options.method === "POST")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Confirm cancel visit" }));
    await screen.findByText("Visit cancelled.");
    const [path, options] = fetch.mock.calls.find(([, options]) => options.method === "POST")!;
    expect(path).toBe("/api/v1/staff/appointments/visit-1/cancel");
    expect(JSON.parse(String(options.body))).toMatchObject({
      expectedVersion: 3,
      expectedRequestVersion: 5,
      operationKey: expect.any(String),
    });
    expect(options.headers).toMatchObject({ "X-CSRF-Token": "csrf-token" });
  });
  it("connects admin assignment search and status filtering without operational actions", async () => {
    const fetch = session("admin");
    open("/admin/assignments");
    await screen.findByText(visit.technicianName);
    fireEvent.change(screen.getByLabelText("Search assignments"), {
      target: { value: "AV-000123" },
    });
    fireEvent.change(screen.getByLabelText("Assignment status"), { target: { value: "active" } });
    await waitFor(() =>
      expect(
        fetch.mock.calls.some(
          ([path]) => path.includes("search=AV-000123") && path.includes("status=active"),
        ),
      ).toBe(true),
    );
    expect(
      screen.queryByRole("button", { name: /Assign technician|Schedule inspection|Reassign/ }),
    ).not.toBeInTheDocument();
    expect(fetch.mock.calls.every(([, options]) => options.method === "GET")).toBe(true);
  });
});
