import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import App from "../src/App";

const user = {
  id: "customer",
  fullName: "Customer Member",
  email: "customer@example.test",
  phone: null,
  avatarUrl: null,
  role: "customer",
  emailVerified: true,
};
const session = { user, csrfToken: "customer-csrf", dashboardPath: "/customer/dashboard" };
function response(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}
function open(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

describe("customer website navigation", () => {
  it("uses the customer header on public pages and supports hover, keyboard, bell, and mobile navigation", async () => {
    const fetch = vi.fn(async (path: string) =>
      response(
        path.includes("/notifications")
          ? {
              userId: user.id,
              unread: 0,
              notifications: [],
              asOf: "2026-11-03T10:00:00Z",
              hasMore: false,
            }
          : session,
      ),
    );
    vi.stubGlobal("fetch", fetch);
    open("/about");
    const account = await screen.findByRole("button", { name: "Account menu" });
    expect(
      screen.queryByRole("navigation", { name: "Workspace navigation" }),
    ).not.toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Main navigation" });
    for (const name of ["Services", "My requests", "Estimates", "Appointments"])
      expect(within(nav).getByRole("link", { name })).toBeInTheDocument();
    await userEvent.hover(account);
    expect(screen.getByRole("link", { name: "Account management" })).toHaveAttribute(
      "href",
      "/customer/profile",
    );
    await userEvent.keyboard("{Escape}");
    expect(account).toHaveFocus();
    expect(account).toHaveAttribute("aria-expanded", "false");
    await userEvent.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: "Log out" })).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    expect(account).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(screen.getByRole("button", { name: "Notifications" }));
    expect(screen.getByRole("region", { name: "Notifications" })).toHaveTextContent(
      "No notifications yet.",
    );
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("region", { name: "Notifications" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Open navigation" }));
    const mobile = screen.getByRole("navigation", { name: "Mobile navigation" });
    expect(within(mobile).queryByRole("link", { name: "Create account" })).not.toBeInTheDocument();
    await userEvent.click(within(mobile).getByRole("link", { name: "My requests" }));
    expect(await screen.findByRole("heading", { name: "My requests" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Mobile navigation" })).not.toBeInTheDocument();
    expect(
      fetch.mock.calls.every(([path]) =>
        [
          "/api/v1/auth/me",
          "/api/v1/customer/dashboard",
          "/api/v1/customer/requests",
          "/api/v1/customer/request-summary",
          "/api/v1/notifications?page=1",
        ].includes(path),
      ),
    ).toBe(true);
  });

  it("keeps the customer signed in after a failed logout and retries with CSRF", async () => {
    let attempts = 0;
    const fetch = vi.fn(async (path: string) => {
      if (path.endsWith("/auth/logout"))
        return ++attempts === 1
          ? response({ error: { code: "UNAVAILABLE", message: "Try logging out again." } }, 503)
          : response(null, 204);
      return response(session);
    });
    vi.stubGlobal("fetch", fetch);
    open("/services");
    await userEvent.click(await screen.findByRole("button", { name: "Account menu" }));
    await userEvent.click(screen.getByRole("button", { name: "Log out" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Try logging out again.");
    await userEvent.click(screen.getByRole("button", { name: "Log out" }));
    expect(await screen.findByRole("heading", { name: "Welcome back." })).toBeInTheDocument();
    const logout = fetch.mock.calls.filter(([path]) => path.endsWith("/auth/logout"));
    expect(logout).toHaveLength(2);
    expect(
      vi
        .mocked(globalThis.fetch)
        .mock.calls.filter(([path]) => String(path).endsWith("/auth/logout"))[1][1]?.headers,
    ).toMatchObject({ "X-CSRF-Token": "customer-csrf" });
    expect(screen.queryByRole("button", { name: "Notifications" })).not.toBeInTheDocument();
  });

  it("returns a customer to the main page after login", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response(session)));
    open("/login");
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: user.email } });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "a long customer password" },
    });
    await userEvent.click(screen.getByRole("button", { name: "Log in" }));
    expect(await screen.findByRole("button", { name: "Account menu" })).toBeInTheDocument();
    expect(
      screen
        .getByRole("navigation", { name: "Mobile quick navigation" })
        .querySelector('[aria-current="page"]'),
    ).toHaveAttribute("href", "/");
  });
});
