import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import App from "../src/App";

function open(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}
function response(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}
function session(role: "customer" | "technician" | "staff" | "admin") {
  const user = {
    id: "real-user",
    fullName: "Bidur Siwakoti",
    email: "bidur@av.test",
    phone: null,
    avatarUrl: null,
    role,
    emailVerified: true,
    ...(role === "technician" ? { technicianStatus: "unverified" } : {}),
  };
  const fetch = vi.fn(async (path: string) =>
    response(
      path.endsWith("/auth/me")
        ? { user, csrfToken: "csrf", dashboardPath: `/${role}/dashboard` }
        : path.endsWith("/admin/overview")
          ? { staff: 2, total: 5, active: 4, suspended: 1 }
          : path.includes("/request-summary")
            ? { total: 0, submitted: 0, underReview: 0, highPriority: 0 }
            : path.includes("/requests")
              ? { requests: [], nextCursor: null }
              : { user, message: "Legacy authorization message" },
    ),
  );
  vi.stubGlobal("fetch", fetch);
  return fetch;
}
describe("role workspaces", () => {
  it.each(["customer", "technician", "staff", "admin"] as const)(
    "loads the %s shell with the real session and no sample records",
    async (role) => {
      const fetch = session(role);
      open(`/${role}/dashboard`);
      expect(
        await screen.findByRole("heading", {
          name:
            role === "technician"
              ? "Professional verification"
              : role === "customer"
                ? "My requests"
                : "Good to see you, Bidur.",
        }),
      ).toBeInTheDocument();
      if (role === "customer" || role === "technician")
        await userEvent.click(screen.getByRole("button", { name: "Account menu" }));
      const profileLink =
        role === "customer" || role === "technician"
          ? screen.getByRole("link", {
              name: role === "customer" ? "Account management" : "My profile",
            })
          : within(screen.getByRole("navigation", { name: "Workspace navigation" })).getByRole(
              "link",
              { name: "My profile" },
            );
      expect(profileLink).toHaveAttribute("href", `/${role}/profile`);
      expect(screen.queryByText("Legacy authorization message")).not.toBeInTheDocument();
      expect(screen.queryByText("Avery Brooks")).not.toBeInTheDocument();
      expect(fetch.mock.calls.filter(([path]) => !path.includes("/notifications"))).toHaveLength(
        role === "admin" || role === "customer" ? 3 : role === "technician" ? 1 : 4,
      );
      await userEvent.click(profileLink);
      expect(
        screen.getByRole("heading", {
          name: role === "customer" ? "Account management" : "My profile",
        }),
      ).toBeInTheDocument();
      if (role === "customer") {
        expect(screen.getByText("bidur@av.test")).toBeInTheDocument();
        expect(screen.queryByText("Account role")).not.toBeInTheDocument();
        expect(screen.getByRole("heading", { name: "Email address" })).toBeInTheDocument();
      } else {
        expect(screen.getByText("Email address").nextElementSibling).toHaveTextContent(
          "bidur@av.test",
        );
      }
      expect(fetch.mock.calls.filter(([path]) => !path.includes("/notifications"))).toHaveLength(
        role === "admin" || role === "customer" ? 3 : role === "technician" ? 1 : 4,
      );
    },
  );
  it("keeps admin-only navigation and routes out of the staff workspace", async () => {
    session("staff");
    open("/staff/team");
    expect(await screen.findByRole("heading", { name: "Page not available" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Team management" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Account management" })).not.toBeInTheDocument();
  });
  it("protects nested dashboard routes before displaying account information", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          response({ error: { code: "UNAUTHENTICATED", message: "Log in." } }, 401),
        ),
    );
    open("/admin/accounts");
    expect(await screen.findByRole("heading", { name: "Welcome back." })).toBeInTheDocument();
    expect(
      screen.queryByRole("navigation", { name: "Workspace navigation" }),
    ).not.toBeInTheDocument();
  });
  it("shows an unverified technician the verification screen without assignments", async () => {
    session("technician");
    open("/technician/verification");
    expect(
      await screen.findByRole("heading", { name: "Professional verification" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Your account is not verified" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Submit inspection" })).not.toBeInTheDocument();
  });
});
describe("isolated dashboard design preview", () => {
  it("replaces the old admin team route with read-only technician assignments", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    open("/preview/admin/team");
    const header = await screen.findByLabelText("Dashboard page header");
    expect(
      await within(header).findByRole("heading", { name: "Technician assignments" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    const nav = screen.getByRole("navigation", { name: "Workspace navigation" });
    expect(within(nav).queryByRole("link", { name: "Team management" })).not.toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: "Technician assignments" })).toHaveAttribute(
      "href",
      "/preview/admin/assignments",
    );
    fireEvent.change(screen.getByRole("textbox", { name: "Search technician assignments" }), {
      target: { value: "AV-1048" },
    });
    const table = screen.getByRole("table");
    expect(within(table).getByText("Marcus Reed")).toBeInTheDocument();
    expect(within(table).getByText("Heating & Cooling")).toBeInTheDocument();
    expect(within(table).queryByText("Kitchen faucet leaking")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Assign and schedule" })).not.toBeInTheDocument();
    await userEvent.click(within(nav).getByRole("link", { name: "Account management" }));
    expect(within(header).getByRole("heading", { name: "Account management" })).toBeInTheDocument();
    expect(
      within(header).getByText("Review account roles and access status across AV Services."),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Create staff account" })).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });
  it("focuses the admin overview on accounts and provides a staff-creation form", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    open("/preview/admin/dashboard");
    await screen.findByRole("heading", { name: "Good to see you, Cameron." });
    expect(screen.getByText("Staff accounts")).toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Workspace navigation" });
    expect(within(nav).getByRole("link", { name: "View service requests" })).toBeInTheDocument();
    for (const name of ["Calendar", "Estimates", "Completion reviews", "Technicians"])
      expect(within(nav).queryByRole("link", { name })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "View schedule" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Create staff account" }));
    const dialog = screen.getByRole("dialog", { name: "Create staff account" });
    expect(within(dialog).getByRole("textbox", { name: "Full name" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Create staff account" })).toBeDisabled();
    expect(fetch).not.toHaveBeenCalled();
  });
  it.each(["AV-1051", "AV-1042", "AV-1040"])("keeps admin request %s read-only", async (id) => {
    open(`/preview/admin/requests/${id}`);
    await screen.findByRole("group", { name: "Request sections" });
    for (const name of [
      "Assign and schedule",
      "Prepare a revision draft",
      "Verify and close request",
      "Approve estimate",
      "Send revision",
    ])
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
  });
  it.each(["reviews", "estimates", "calendar"])(
    "blocks direct admin access to the %s operation screen",
    async (section) => {
      open(`/preview/admin/${section}`);
      expect(
        await screen.findByRole("heading", { name: "Page not available" }),
      ).toBeInTheDocument();
    },
  );
  it("offers admin access revocation as a frontend confirmation without saving changes", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    open("/preview/admin/accounts");
    await screen.findByRole("heading", { name: "Account management" });
    await userEvent.click(screen.getByRole("button", { name: /Avery Brooks/ }));
    const dialog = screen.getByRole("dialog", { name: "Avery Brooks" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Revoke account access" }));
    expect(within(dialog).getByRole("button", { name: "Confirm revocation" })).toBeDisabled();
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(
      within(dialog).queryByRole("button", { name: "Confirm revocation" }),
    ).not.toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });
  it("filters sample requests and shows customer details without internal notes", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    open("/preview/customer/requests");
    const search = await screen.findByRole("textbox", { name: "Search requests" });
    fireEvent.change(search, { target: { value: "faucet" } });
    expect(screen.queryByText("AC not cooling evenly")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("link", { name: "View AV-1042" }));
    expect(screen.getByRole("heading", { name: "Kitchen faucet leaking" })).toBeInTheDocument();
    expect(screen.queryByText("Internal staff note")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Estimate", exact: true }));
    expect(screen.getByText("$145.00")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Approve estimate" })).toBeDisabled();
    expect(fetch).not.toHaveBeenCalled();
  });
  it("does not show other customer records even when a preview ID is guessed", async () => {
    vi.stubGlobal("fetch", vi.fn());
    open("/preview/customer/requests/AV-1051");
    expect(await screen.findByRole("heading", { name: "Page not available" })).toBeInTheDocument();
    expect(screen.queryByText("Jordan Ellis")).not.toBeInTheDocument();
  });
  it("supports verified-technician assignment forms without submitting work", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    open("/preview/staff/requests/AV-1051");
    expect(
      await screen.findByRole("heading", { name: "Assign an inspection" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Marcus Reed" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Taylor Morgan" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Assign and schedule" })).toBeDisabled();
    expect(screen.getByText("Internal staff note")).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });
  it("supports schedule navigation and date filtering in Central Time", async () => {
    open("/preview/customer/appointments");
    expect(await screen.findByRole("heading", { name: "November 2026" })).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "2026-11-05, appointments scheduled" }),
    );
    expect(screen.getByText("9:00 AM CT · Inspection")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Next month" }));
    expect(screen.getByRole("heading", { name: "December 2026" })).toBeInTheDocument();
    expect(screen.queryByText("AC not cooling evenly")).not.toBeInTheDocument();
  });
  it("opens and closes mobile navigation and account review dialogs", async () => {
    open("/preview/admin/accounts");
    await screen.findByRole("heading", { name: "Account management" });
    await userEvent.click(screen.getByRole("button", { name: "Open navigation" }));
    expect(screen.getByRole("dialog", { name: "Workspace menu" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Close navigation" }));
    expect(screen.queryByRole("dialog", { name: "Workspace menu" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Taylor Morgan/ }));
    expect(screen.getByRole("dialog", { name: "Taylor Morgan" })).toHaveTextContent(
      "Professional verification",
    );
    await userEvent.click(screen.getByRole("button", { name: "Close account details" }));
    expect(screen.queryByRole("dialog", { name: "Taylor Morgan" })).not.toBeInTheDocument();
  });
});
