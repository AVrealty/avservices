import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import App from "../src/App";

function response(body: unknown, status = 200) {
  return { ok: status < 400, status, json: async () => body } as Response;
}
function mockSession(verified = true) {
  const user = {
    id: "technician",
    fullName: "Alex Technician",
    email: "alex@example.test",
    phone: null,
    avatarUrl: null,
    role: "technician",
    technicianStatus: verified ? "verified" : "unverified",
    emailVerified: true,
  };
  const session = { user, csrfToken: "technician-csrf", dashboardPath: "/technician/dashboard" };
  const fetch = vi.fn(async (path: string, options?: RequestInit) => {
    if (path.endsWith("/auth/logout")) return response(null, 204);
    if (path.includes("/technician/jobs")) return response({ requests: [], nextCursor: null });
    if (path.includes("/technician/appointments?"))
      return response({ appointments: [], hasMore: false });
    if (options?.method === "POST" && path.endsWith("/profile"))
      return response({ user, message: "Profile updated." });
    return response(session);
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
describe("technician website navigation", () => {
  it("keeps the unverified design preview restricted after redirecting its old dashboard URL", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    open("/preview/technician/dashboard?verification=unverified");
    expect(
      await screen.findByRole("heading", { name: "Your account is not verified" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("navigation", { name: "Workspace navigation" }),
    ).not.toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });
  it("uses technician links on public pages and bottom navigation without customer actions", async () => {
    mockSession();
    open("/about");
    await screen.findByRole("button", { name: "Account menu" });
    const nav = screen.getByRole("navigation", { name: "Main navigation" });
    expect(within(nav).getByRole("link", { name: "Assigned jobs" })).toHaveAttribute(
      "href",
      "/technician/jobs",
    );
    expect(within(nav).getByRole("link", { name: "My schedule" })).toHaveAttribute(
      "href",
      "/technician/schedule",
    );
    expect(within(nav).queryByRole("link", { name: "Overview" })).not.toBeInTheDocument();
    expect(
      within(screen.getByRole("banner")).queryByRole("link", { name: "Request a service" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Register as a technician" }),
    ).not.toBeInTheDocument();
    const quick = screen.getByRole("navigation", { name: "Mobile quick navigation" });
    expect(within(quick).getAllByRole("link")).toHaveLength(4);
    for (const label of ["Home", "Jobs", "Schedule", "Account"])
      expect(within(quick).getByRole("link", { name: label })).toBeInTheDocument();
    expect(quick).toHaveClass("lg:hidden", "grid-cols-4");
    expect(quick.className).toContain("safe-area-inset-bottom");
    await userEvent.click(within(quick).getByRole("link", { name: "Jobs" }));
    expect(await screen.findByRole("heading", { name: "Assigned jobs" })).toBeInTheDocument();
    expect(
      screen
        .getByRole("navigation", { name: "Mobile quick navigation" })
        .querySelector('[aria-current="page"]'),
    ).toHaveAttribute("href", "/technician/jobs");
    expect(
      screen.queryByRole("navigation", { name: "Workspace navigation" }),
    ).not.toBeInTheDocument();
    await userEvent.click(
      within(screen.getByRole("navigation", { name: "Mobile quick navigation" })).getByRole(
        "link",
        { name: "Schedule" },
      ),
    );
    expect(await screen.findByRole("heading", { name: "My schedule" })).toBeInTheDocument();
  });
  it("highlights Jobs on nested request routes and Account on the profile page", async () => {
    const fetch = mockSession();
    open("/technician/jobs/unknown-request");
    await screen.findByRole("button", { name: "Account menu" });
    let quick = screen.getByRole("navigation", { name: "Mobile quick navigation" });
    expect(within(quick).getByRole("link", { name: "Jobs" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await userEvent.click(within(quick).getByRole("link", { name: "Account" }));
    expect(await screen.findByRole("heading", { name: "My profile" })).toBeInTheDocument();
    quick = screen.getByRole("navigation", { name: "Mobile quick navigation" });
    expect(within(quick).getByRole("link", { name: "Account" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(fetch.mock.calls.every(([path]) => !path.includes("/technician/dashboard"))).toBe(true);
  });
  it("keeps verification accessible on mobile without fetching jobs for unverified technicians", async () => {
    const fetch = mockSession(false);
    open("/technician/jobs");
    await screen.findByRole("heading", { name: "Your account is not verified" });
    const quick = screen.getByRole("navigation", { name: "Mobile quick navigation" });
    expect(quick).toHaveClass("grid-cols-5");
    await userEvent.click(within(quick).getByRole("link", { name: "Verification" }));
    expect(
      await screen.findByRole("heading", { name: "Professional verification" }),
    ).toBeInTheDocument();
    expect(
      fetch.mock.calls.every(
        ([path]) =>
          !path.includes("/technician/jobs") && !path.includes("/technician/appointments"),
      ),
    ).toBe(true);
  });
  it("closes the mobile menu on navigation and logs out using the technician session", async () => {
    const fetch = mockSession();
    open("/technician/jobs");
    await screen.findByRole("heading", { name: "Assigned jobs" });
    await userEvent.click(screen.getByRole("button", { name: "Open navigation" }));
    const mobile = screen.getByRole("navigation", { name: "Mobile navigation" });
    expect(within(mobile).queryByRole("link", { name: "Create account" })).not.toBeInTheDocument();
    await userEvent.click(within(mobile).getByRole("link", { name: "My schedule" }));
    await screen.findByRole("heading", { name: "My schedule" });
    expect(screen.queryByRole("navigation", { name: "Mobile navigation" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Account menu" }));
    expect(screen.getByRole("link", { name: "My profile" })).toHaveAttribute(
      "href",
      "/technician/profile",
    );
    await userEvent.click(screen.getByRole("button", { name: "Log out" }));
    await screen.findByRole("heading", { name: "Welcome back." });
    const [, options] = fetch.mock.calls.find(([path]) => path.endsWith("/auth/logout"))!;
    expect(options?.headers).toMatchObject({ "X-CSRF-Token": "technician-csrf" });
  });
  it("lands on the website after password login", async () => {
    const fetch = mockSession();
    open("/login");
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "alex@example.test" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "a sufficiently long password" },
    });
    await userEvent.click(screen.getByRole("button", { name: "Log in" }));
    await screen.findByRole("button", { name: "Account menu" });
    await waitFor(() =>
      expect(
        screen
          .getByRole("navigation", { name: "Mobile quick navigation" })
          .querySelector('[aria-current="page"]'),
      ).toHaveAttribute("href", "/"),
    );
    expect(
      fetch.mock.calls.some(
        ([path]) =>
          path.endsWith("/technician/dashboard") || path.endsWith("/technician/job-summary"),
      ),
    ).toBe(false);
  });
});
