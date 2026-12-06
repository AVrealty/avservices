import { act, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import App from "../src/App";
import { useCustomerResource } from "../src/components/customer/useCustomerResource";

const gate = vi.hoisted(() => {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
});
vi.mock("../src/pages/customer/CustomerAppointmentsPage", async () => {
  await gate.promise;
  return { CustomerAppointmentsPage: () => <h1>Visit calendar ready</h1> };
});
const user = {
  id: "customer",
  fullName: "Customer Name",
  email: "customer@example.test",
  phone: null,
  avatarUrl: null,
  role: "customer",
  emailVerified: true,
};
const session = { user, csrfToken: "csrf", dashboardPath: "/customer/dashboard" };
const response = (data: unknown, status = 200) =>
  ({ ok: status < 400, status, json: async () => data }) as Response;
function open(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

describe("account loading experience", () => {
  it("renders public chrome and a profile skeleton without exposing private content before authentication", async () => {
    let finish!: (response: Response) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            finish = resolve;
          }),
      ),
    );
    open("/customer/profile");
    expect(screen.getByRole("link", { name: "AV Services home" })).toBeInTheDocument();
    expect(screen.getByRole("contentinfo")).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Loading your account…" })).toHaveAttribute(
      "aria-busy",
      "true",
    );
    expect(screen.queryByText("Checking your session…")).not.toBeInTheDocument();
    expect(screen.queryByText(user.email)).not.toBeInTheDocument();
    await act(async () => {
      finish(response({ error: { code: "UNAUTHENTICATED", message: "Log in" } }, 401));
    });
    expect(await screen.findByRole("heading", { name: "Welcome back." })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Account management" })).not.toBeInTheDocument();
  });
  it("reuses the verified public session and keeps the current page while a destination module loads", async () => {
    const fetch = vi.fn(async (path: string) =>
      response(
        path.includes("notifications")
          ? { userId: user.id, unread: 0, notifications: [], hasMore: false }
          : session,
      ),
    );
    vi.stubGlobal("fetch", fetch);
    open("/about");
    await userEvent.click(await screen.findByRole("button", { name: "Account menu" }));
    await userEvent.click(screen.getByRole("link", { name: "Account management" }));
    await screen.findByRole("heading", { name: user.fullName });
    await userEvent.click(
      within(screen.getByRole("navigation", { name: "Main navigation" })).getByRole("link", {
        name: "Appointments",
        exact: true,
      }),
    );
    expect(screen.getByRole("heading", { name: user.fullName })).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Loading page…" })).toBeInTheDocument();
    await act(async () => {
      gate.resolve();
    });
    expect(
      await screen.findByRole("heading", { name: "Visit calendar ready" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("status", { name: "Loading page…" })).not.toBeInTheDocument();
    expect(fetch.mock.calls.filter(([path]) => path.endsWith("/auth/me"))).toHaveLength(1);
  });
  it("retains the shell on session-check failure and offers a working retry", async () => {
    let attempts = 0;
    const fetch = vi.fn(async (path: string) =>
      path.endsWith("/auth/me") && ++attempts === 1
        ? response(
            { error: { code: "UNAVAILABLE", message: "Account temporarily unavailable" } },
            503,
          )
        : response(
            path.includes("notifications")
              ? { userId: user.id, unread: 0, notifications: [], hasMore: false }
              : session,
          ),
    );
    vi.stubGlobal("fetch", fetch);
    open("/customer/profile");
    expect(
      await screen.findByRole("heading", { name: "Unable to load your account" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "AV Services home" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: user.fullName })).toBeInTheDocument();
  });
});

describe("background customer refreshes", () => {
  it("retains existing data during refresh, exposes errors, and never carries it to another record", async () => {
    let finish!: (response: Response) => void;
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(response({ value: "Existing data" }))
      .mockImplementation(
        () =>
          new Promise<Response>((resolve) => {
            finish = resolve;
          }),
      );
    vi.stubGlobal("fetch", fetch);
    const { result, rerender } = renderHook(
      ({ path }) => useCustomerResource<{ value: string }>(path),
      { initialProps: { path: "/customer/requests/first" } },
    );
    await waitFor(() => expect(result.current.data?.value).toBe("Existing data"));
    act(() => result.current.reload());
    expect(result.current.refreshing).toBe(true);
    expect(result.current.data?.value).toBe("Existing data");
    await act(async () => {
      finish(response({ error: { code: "UNAVAILABLE", message: "Refresh failed" } }, 503));
    });
    expect(result.current.data?.value).toBe("Existing data");
    expect(result.current.error).toBe("Refresh failed");
    rerender({ path: "/customer/requests/second" });
    expect(result.current.data).toBeUndefined();
    expect(result.current.error).toBeUndefined();
  });
  it("discards retained private data after an authorization failure", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(response({ value: "Private data" }))
      .mockResolvedValueOnce(
        response({ error: { code: "FORBIDDEN", message: "Access removed" } }, 403),
      );
    vi.stubGlobal("fetch", fetch);
    const { result } = renderHook(() =>
      useCustomerResource<{ value: string }>("/customer/requests/first"),
    );
    await waitFor(() => expect(result.current.data?.value).toBe("Private data"));
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.error).toBe("Access removed"));
    expect(result.current.data).toBeUndefined();
  });
});
