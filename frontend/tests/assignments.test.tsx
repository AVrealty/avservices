import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LiveAssignmentPanel } from "../src/components/dashboard/LiveAssignmentPanel";
import { DashboardSessionContext } from "../src/components/dashboard/dashboardSessionContext";
import { AppointmentForm } from "../src/components/staff/AppointmentForm";
import { AppointmentControls } from "../src/components/staff/AppointmentControls";
import { inspectionDateLabel, inspectionToday } from "../src/utils/inspectionDate";
import type { SavedRequest } from "../src/types/requests";
import type { Appointment, Assignment } from "../src/types/assignments";
import type { Role } from "../src/services/auth";

const technician = {
  id: "technician-1",
  fullName: "Alex Technician",
  avatarUrl: null,
  eligible: true,
  upcomingVisits: 2,
  activeAssignments: 3,
  accountStatus: "active",
  verificationStatus: "verified",
};
const request: SavedRequest = {
  id: "request-1",
  reference: "AV-000123",
  status: "under_review",
  priority: "normal",
  version: 2,
  city: "San Antonio",
  streetAddress: "123 Example St",
  stateCode: "TX",
  countryCode: "US",
  postalCode: "78253",
  createdAt: "2026-11-03T10:00:00Z",
  updatedAt: "2026-11-03T10:00:00Z",
  description: "Fix the fridge and the electrical panel.",
  location: { latitude: 29.42, longitude: -98.49, accuracyMeters: null },
  preferredTiming: null,
  items: [
    { id: "item-1", categoryId: "appliances", categoryName: "Appliance Repair" },
    { id: "item-2", categoryId: "electrical", categoryName: "Electrical" },
  ],
  attachments: [],
  events: [],
  assignments: [],
};
const visit: Appointment = {
  id: "visit-1",
  assignmentId: "group-1",
  assignmentStatus: "active",
  requestId: request.id,
  reference: request.reference,
  city: request.city,
  technicianName: technician.fullName,
  inspectionDate: "2027-01-04",
  status: "scheduled",
  version: 3,
  requestVersion: 5,
};
const group: Assignment = {
  id: "group-1",
  requestId: request.id,
  reference: request.reference,
  city: request.city,
  status: "active",
  version: 2,
  createdAt: request.createdAt,
  endedAt: null,
  technician,
  services: request.items.map((item) => ({
    id: item.id,
    categoryName: item.categoryName,
    releasedAt: null,
  })),
  appointments: [visit],
};
const response = (body: unknown, status = 200) =>
  ({ ok: status < 400, status, json: async () => body }) as Response;
function panel(role: Role, saved = request, onUpdated = vi.fn()) {
  render(
    <DashboardSessionContext.Provider
      value={{
        session: {
          user: {
            id: "viewer",
            fullName: "Viewer",
            email: "viewer@example.test",
            phone: null,
            avatarUrl: null,
            emailVerified: true,
            role,
          },
          csrfToken: "csrf-token",
          dashboardPath: `/${role}/dashboard`,
        },
        staffVersion: 0,
        refreshStaff: vi.fn(),
        updateProfile: vi.fn(),
      }}
    >
      <LiveAssignmentPanel request={saved} role={role} onUpdated={onUpdated} onRefresh={vi.fn()} />
    </DashboardSessionContext.Provider>,
  );
  return onUpdated;
}
async function chooseServices() {
  await screen.findByRole("option", { name: /Alex Technician/ });
  fireEvent.change(screen.getByLabelText("Technician"), { target: { value: technician.id } });
  fireEvent.click(screen.getByRole("checkbox", { name: "Appliance Repair" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Electrical" }));
}
describe("assignment interface", () => {
  it("sends only the inspection date with assignment and request versions when staff schedules a visit", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        response({ request: { ...request, version: 3 }, message: "Inspection scheduled." }),
      );
    vi.stubGlobal("fetch", fetch);
    const updated = panel("staff", { ...request, assignments: [{ ...group, appointments: [] }] });
    fireEvent.click(screen.getByRole("button", { name: "Plan visit" }));
    const date = inspectionToday(new Date(Date.now() + 7 * 86_400_000));
    fireEvent.change(screen.getByLabelText("Visit date"), { target: { value: date } });
    fireEvent.click(screen.getByRole("button", { name: "Schedule visit" }));
    await waitFor(() => expect(updated).toHaveBeenCalledTimes(1));
    expect(fetch.mock.calls[0][0]).toBe("/api/v1/staff/assignments/group-1/appointments");
    expect(JSON.parse(String(fetch.mock.calls[0][1].body))).toEqual({
      inspectionDate: date,
      expectedRequestVersion: 2,
      expectedVersion: 2,
      operationKey: expect.any(String),
    });
  });
  it("assigns multiple service types with CSRF, version, and an operation key", async () => {
    const fetch = vi.fn(async (_path: string, options: RequestInit) =>
      options.method === "POST"
        ? response({
            request: { ...request, version: 3, status: "assigned", assignments: [group] },
            message: "Assignment saved.",
          })
        : response({ technicians: [technician], hasMore: false }),
    );
    vi.stubGlobal("fetch", fetch);
    const updated = panel("staff");
    await chooseServices();
    fireEvent.click(screen.getByRole("button", { name: "Assign technician" }));
    await waitFor(() => expect(updated).toHaveBeenCalled());
    const [path, options] = fetch.mock.calls.find(([, options]) => options.method === "POST")!;
    expect(path).toBe("/api/v1/staff/requests/request-1/assignments");
    expect(options.headers).toMatchObject({ "X-CSRF-Token": "csrf-token" });
    expect(JSON.parse(String(options.body))).toEqual({
      technicianId: technician.id,
      requestItemIds: ["item-1", "item-2"],
      expectedRequestVersion: 2,
      operationKey: expect.any(String),
    });
    expect(screen.queryByRole("textbox", { name: /description/i })).not.toBeInTheDocument();
    expect(await screen.findByText("Assignment saved.")).toBeInTheDocument();
  });
  it("keeps the same operation body on a lost-response retry and disables editing", async () => {
    let attempts = 0;
    const fetch = vi.fn(async (_path: string, options: RequestInit) => {
      if (options.method !== "POST") return response({ technicians: [technician], hasMore: false });
      if (++attempts === 1) throw new TypeError("Connection lost after commit");
      return response({ request: { ...request, version: 3 }, message: "Assignment confirmed." });
    });
    vi.stubGlobal("fetch", fetch);
    const updated = panel("staff");
    await chooseServices();
    fireEvent.click(screen.getByRole("button", { name: "Assign technician" }));
    await screen.findByRole("button", { name: "Retry update" });
    expect(screen.getByLabelText("Technician")).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Electrical" })).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Retry update" }));
    await waitFor(() => expect(updated).toHaveBeenCalledTimes(1));
    const calls = fetch.mock.calls.filter(([, options]) => options.method === "POST");
    expect(calls).toHaveLength(2);
    expect(calls[1][1].body).toBe(calls[0][1].body);
  });
  it("preserves selected services and offers refresh after a confirmed conflict", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_path: string, options: RequestInit) =>
        options.method === "POST"
          ? response(
              {
                error: {
                  code: "OPERATION_CONFLICT",
                  message: "Refresh the request before continuing.",
                },
              },
              409,
            )
          : response({ technicians: [technician], hasMore: false }),
      ),
    );
    const updated = panel("staff");
    await chooseServices();
    fireEvent.click(screen.getByRole("button", { name: "Assign technician" }));
    await screen.findByRole("button", { name: "Refresh service details" });
    expect(screen.queryByRole("button", { name: "Retry update" })).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Electrical" })).toBeChecked();
    expect(screen.getByLabelText("Technician")).toHaveValue(technician.id);
    expect(updated).not.toHaveBeenCalled();
  });
  it.each(["customer", "technician", "admin"] as const)(
    "keeps %s assignment information read-only",
    (role) => {
      const fetch = vi.fn();
      vi.stubGlobal("fetch", fetch);
      panel(role, { ...request, assignments: [group] });
      expect(screen.getByText(technician.fullName)).toBeInTheDocument();
      expect(
        screen.queryByRole("button", {
          name: /Assign technician|Reassign|Schedule visit|Cancel visit|Reschedule|End assignment/,
        }),
      ).not.toBeInTheDocument();
      expect(fetch).not.toHaveBeenCalled();
    },
  );
  it("requires confirmation before cancelling an appointment", async () => {
    const cancel = vi.fn().mockResolvedValue(true);
    render(
      <AppointmentControls
        appointment={visit}
        disabled={false}
        onCancel={cancel}
        onReschedule={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancel visit" }));
    expect(cancel).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirm cancel visit" }));
    await waitFor(() => expect(cancel).toHaveBeenCalledTimes(1));
  });
  it.each([
    { ...visit, assignmentStatus: "ended" as const },
    { ...visit, canManage: false },
  ])("does not offer mutations for protected visits: %j", (appointment) => {
    render(
      <AppointmentControls
        appointment={appointment}
        disabled={false}
        onCancel={vi.fn()}
        onReschedule={vi.fn()}
      />,
    );
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
describe("date-only inspections", () => {
  it("displays the calendar date without browser timezone shifts", () => {
    expect(inspectionDateLabel("2026-03-08")).toBe("Mar 8, 2026");
    expect(inspectionDateLabel("2026-11-01")).toBe("Nov 1, 2026");
    expect(inspectionToday(new Date("2026-11-04T03:00:00Z"))).toBe("2026-11-03");
  });
  it("preserves the original date when rescheduling", () => {
    render(<AppointmentForm appointment={visit} disabled={false} onSave={vi.fn()} />);
    expect(screen.getByLabelText("Visit date")).toHaveValue("2027-01-04");
  });
  it("submits one inspection date without times or a timezone", async () => {
    const save = vi.fn().mockResolvedValue(true);
    const chosenDate = inspectionToday(new Date(Date.now() + 7 * 86_400_000));
    render(<AppointmentForm disabled={false} onSave={save} />);
    fireEvent.change(screen.getByLabelText("Visit date"), {
      target: { value: chosenDate },
    });
    expect(screen.queryByLabelText("Inspection starts")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Inspection ends")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Time zone")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Schedule visit" }));
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith({
        inspectionDate: chosenDate,
      }),
    );
  });
});
