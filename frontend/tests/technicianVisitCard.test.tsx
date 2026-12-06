import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CustomerAppointmentsPage } from "../src/pages/customer/CustomerAppointmentsPage";
import { mount, response } from "./work.helpers";

const visit = {
  id: "visit-1",
  requestId: "request-1",
  reference: "AV-000001",
  inspectionDate: "2026-11-07",
  services: ["Plumbing"],
  city: "Austin",
  technicianName: "Technician",
  status: "scheduled",
  assignmentStatus: "active",
};
const request = {
  id: "request-1",
  items: [{ id: "item-1", categoryName: "Plumbing" }],
  streetAddress: "123 Main Street",
  city: "Austin",
  stateCode: "TX",
  postalCode: "78701",
  location: { latitude: 30.26, longitude: -97.74 },
  customer: {
    fullName: "Home Owner",
    phone: "+15125550123",
    secondaryPhone: "+15125550124",
    email: "owner@example.test",
  },
};

describe("technician calendar request card", () => {
  it("updates the right card from calendar selections without opening a modal", async () => {
    const fetch = vi.fn(async (url: string) =>
      response(
        url.includes("/appointments?")
          ? {
              appointments: [
                visit,
                {
                  ...visit,
                  id: "visit-2",
                  requestId: "request-2",
                  services: ["Electrical"],
                  inspectionDate: "2026-11-08",
                },
              ],
              hasMore: false,
            }
          : {
              request: url.includes("request-2")
                ? { ...request, id: "request-2", streetAddress: "456 Oak Street" }
                : request,
            },
      ),
    );
    vi.stubGlobal("fetch", fetch);
    mount(
      "technician",
      <CustomerAppointmentsPage role="technician" />,
      "/technician/schedule?month=2026-11",
    );
    fireEvent.click(await screen.findByRole("button", { name: /Select request: Plumbing/ }));
    const drawer = within(screen.getByRole("region", { name: "Selected service request" }));
    expect(await drawer.findByText(/123 Main Street/)).toHaveTextContent("Austin, TX 78701");
    expect(drawer.getByText("Plumbing")).toBeInTheDocument();
    expect(drawer.getByRole("link", { name: "+15125550123" })).toHaveAttribute(
      "href",
      "tel:+15125550123",
    );
    expect(drawer.getByRole("link", { name: "+15125550124" })).toHaveAttribute(
      "href",
      "tel:+15125550124",
    );
    expect(drawer.getByRole("link", { name: "owner@example.test" })).toHaveAttribute(
      "href",
      "mailto:owner@example.test",
    );
    expect(drawer.getByRole("link", { name: "View request in detail" })).toHaveAttribute(
      "href",
      "/technician/jobs/request-1",
    );
    expect(fetch.mock.calls[1][0]).toContain("/technician/jobs/request-1");
    fireEvent.click(screen.getByRole("button", { name: /Select request: Electrical/ }));
    expect(await screen.findByText(/456 Oak Street/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View request in detail" })).toHaveAttribute(
      "href",
      "/technician/jobs/request-2",
    );
    expect(screen.queryByText(/123 Main Street/)).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("");
  });

  it("keeps the detail button available on failure and retries missing contact values", async () => {
    let fail = true;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("/appointments?"))
          return response({ appointments: [visit], hasMore: false });
        if (fail) return response({ error: { message: "Request unavailable." } }, 503);
        return response({
          request: { ...request, customer: { fullName: "Home Owner", phone: null } },
        });
      }),
    );
    mount(
      "technician",
      <CustomerAppointmentsPage role="technician" />,
      "/technician/schedule?month=2026-11",
    );
    fireEvent.click(await screen.findByRole("button", { name: /Select request: Plumbing/ }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View request in detail" })).toHaveClass("bg-brand");
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findAllByText("Not provided")).toHaveLength(3);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
