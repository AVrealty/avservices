import { useState } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { CustomerAccountSettings } from "../src/components/customer/CustomerAccountSettings";
import { DashboardSessionContext } from "../src/components/dashboard/dashboardSessionContext";
import type { AuthUser } from "../src/services/auth";

const initial: AuthUser = {
  id: "member",
  fullName: "Customer Name",
  email: "current@example.test",
  phone: null,
  secondaryPhone: null,
  avatarUrl: null,
  role: "customer",
  emailVerified: true,
};
const response = (data: unknown, status = 200) =>
  ({ ok: status < 400, status, json: async () => data }) as Response;
function Harness({ preview = false }: { preview?: boolean }) {
  const [user, setUser] = useState(initial);
  return (
    <MemoryRouter>
      <DashboardSessionContext.Provider
        value={{
          session: { user, csrfToken: "csrf", dashboardPath: "/customer/dashboard" },
          updateProfile: setUser,
          staffVersion: 0,
          refreshStaff: () => {},
        }}
      >
        <CustomerAccountSettings user={user} preview={preview} />
      </DashboardSessionContext.Provider>
    </MemoryRouter>
  );
}

describe("customer account settings", () => {
  it("offers technician profile, email and security settings without customer payments", async () => {
    render(
      <MemoryRouter>
        <CustomerAccountSettings user={{ ...initial, role: "technician" }} preview />
      </MemoryRouter>,
    );
    const navigation = within(screen.getByRole("navigation", { name: "Account settings" }));
    expect(navigation.getAllByRole("link").map((link) => link.textContent)).toEqual([
      "Profile",
      "Email address",
      "Security",
    ]);
    expect(screen.queryByText("Payment history")).not.toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Save profile" })).toBeInTheDocument();
  });
  it("keeps settings vertically arranged, saves secondary phone and opens sections without losing email draft", async () => {
    const fetch = vi.fn(async (_path: string, options?: RequestInit) =>
      response({
        user: { ...initial, ...JSON.parse(String(options?.body)) },
        message: "Profile saved",
      }),
    );
    vi.stubGlobal("fetch", fetch);
    render(<Harness />);
    expect(screen.getByRole("navigation", { name: "Account settings" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Reset password" })).not.toBeInTheDocument();
    const phone = await screen.findByLabelText(/^Secondary phone number/);
    await userEvent.type(phone, "5125550199");
    await userEvent.click(screen.getByRole("button", { name: "Save profile" }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body)).secondaryPhone).toBe("+15125550199");
    expect((fetch.mock.calls[0][1]?.headers as Record<string, string>)["X-CSRF-Token"]).toBe(
      "csrf",
    );
    await userEvent.click(screen.getByRole("link", { name: "Email address" }));
    const email = await screen.findByLabelText("New email address");
    await userEvent.type(email, "draft@example.test");
    const summary = screen.getByRole("heading", { name: "Email address" }).closest("summary")!;
    await userEvent.click(summary);
    await userEvent.click(summary);
    expect(email).toHaveValue("draft@example.test");
  });
  it("keeps the existing email until both codes are verified and preserves inputs after rejection", async () => {
    let reject = true;
    const fetch = vi.fn(async (path: string) => {
      if (path.endsWith("/request")) return response({ message: "Codes sent" });
      if (reject)
        return response(
          { error: { code: "INVALID_EMAIL_CHANGE_CODE", message: "Check both codes" } },
          400,
        );
      return response({
        user: { ...initial, email: "new@example.test" },
        message: "Email verified",
      });
    });
    vi.stubGlobal("fetch", fetch);
    render(<Harness />);
    await userEvent.click(screen.getByRole("link", { name: "Email address" }));
    await userEvent.type(await screen.findByLabelText("New email address"), "new@example.test");
    await userEvent.click(screen.getByRole("button", { name: "Send verification codes" }));
    await userEvent.type(await screen.findByLabelText("Code sent to current email"), "ABCD2345");
    await userEvent.type(screen.getByLabelText("Code sent to new email"), "WXYZ6789");
    expect(
      within(screen.getByRole("region", { name: "Profile details" })).getByText(initial.email),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Verify and change email" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Check both codes");
    expect(screen.getByLabelText("Code sent to new email")).toHaveValue("WXYZ6789");
    reject = false;
    await userEvent.click(screen.getByRole("button", { name: "Verify and change email" }));
    await waitFor(() =>
      expect(
        within(screen.getByRole("region", { name: "Profile details" })).getByText(
          "new@example.test",
        ),
      ).toBeInTheDocument(),
    );
    expect(
      JSON.parse(String((fetch.mock.calls as unknown as [string, RequestInit][]).at(-1)![1].body)),
    ).toEqual({ email: "new@example.test", currentCode: "ABCD2345", newCode: "WXYZ6789" });
  });
  it("changes password inside settings and validates confirmation before posting", async () => {
    const fetch = vi.fn<(path: string, options?: RequestInit) => Promise<Response>>(async (path) =>
      path.endsWith("/security")
        ? response({ hasPassword: true })
        : response({ message: "Password updated" }),
    );
    vi.stubGlobal("fetch", fetch);
    render(<Harness />);
    await userEvent.click(screen.getByRole("link", { name: "Security" }));
    await userEvent.type(await screen.findByLabelText("Current password"), "CurrentPassword12");
    await userEvent.type(screen.getByLabelText("New password"), "NewPassword1234");
    await userEvent.type(screen.getByLabelText("Confirm new password"), "MismatchPassword");
    await userEvent.click(screen.getByRole("button", { name: "Update password" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("New passwords must match");
    expect(fetch).toHaveBeenCalledTimes(1);
    await userEvent.clear(screen.getByLabelText("Confirm new password"));
    await userEvent.type(screen.getByLabelText("Confirm new password"), "NewPassword1234");
    await userEvent.click(screen.getByRole("button", { name: "Update password" }));
    expect(await screen.findByText("Password updated")).toBeInTheDocument();
    expect(fetch.mock.calls[1][0]).toBe("/api/v1/profile/password");
    expect(JSON.parse(String(fetch.mock.calls[1][1]?.body))).toEqual({
      currentPassword: "CurrentPassword12",
      newPassword: "NewPassword1234",
    });
    expect(screen.getByLabelText("Current password")).toHaveValue("");
  });
  it("shows Google password guidance and loads invoice history only when requested", async () => {
    const fetch = vi.fn(async (path: string) =>
      path.endsWith("/security")
        ? response({ hasPassword: false })
        : response({
            viewerId: initial.id,
            page: 1,
            hasNext: false,
            payments: [
              {
                id: "paid-id",
                requestId: "request-id",
                reference: "AV-000002",
                serviceName: "Lawn care & repairs",
                amountCents: 15200,
                currency: "USD",
                method: "cash",
                paidAt: "2026-11-03T10:00:00Z",
              },
            ],
          }),
    );
    vi.stubGlobal("fetch", fetch);
    render(<Harness />);
    await screen.findByLabelText("Full name");
    expect(fetch).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("link", { name: "Security" }));
    expect(await screen.findByText(/You sign in with Google/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Current password")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("link", { name: "Payment history" }));
    expect(await screen.findByRole("table")).toHaveTextContent("Lawn care & repairs");
    expect(screen.getByRole("table")).toHaveTextContent("$152.00");
    expect(screen.getByRole("link", { name: "View invoice for AV-000002" })).toHaveAttribute(
      "href",
      "/api/v1/payments/paid-id/invoice",
    );
  });
  it("keeps live security and payment reads out of design previews", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    render(<Harness preview />);
    await userEvent.click(screen.getByRole("link", { name: "Payment history" }));
    expect(await screen.findByText(/Design preview only. Sign in/)).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });
});
