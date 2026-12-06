import { fireEvent, render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import App from "../src/App";

const staffUser = {
  id: "staff-id",
  fullName: "Staff Member",
  email: "staff@av.test",
  phone: null,
  avatarUrl: null,
  role: "staff",
  emailVerified: false,
  emailVerificationRequired: false,
};
const pending = {
  user: staffUser,
  csrfToken: "staff-csrf",
  dashboardPath: "/staff/dashboard",
  passwordChangeRequired: true,
  nextPath: "/change-password",
};
const admin = {
  user: {
    ...staffUser,
    id: "admin-id",
    fullName: "Admin Member",
    role: "admin",
    emailVerified: true,
  },
  csrfToken: "admin-csrf",
};
const staffRecord = {
  id: "11111111-1111-4111-8111-111111111111",
  fullName: "New Staff",
  email: "new@av.test",
  phone: null,
  accountStatus: "active",
  createdAt: "2026-11-02T00:00:00Z",
  mustChangePassword: true,
  temporaryPasswordExpiresAt: "2026-11-03T00:00:00Z",
};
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
describe("staff onboarding UI", () => {
  it("routes temporary-password login to the required change page and submits with CSRF", async () => {
    const fetch = vi.fn(async (path: string) =>
      response(
        path.endsWith("/auth/change-password")
          ? { message: "Your password has been changed. Log in with your new password." }
          : pending,
      ),
    );
    vi.stubGlobal("fetch", fetch);
    open("/login");
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: staffUser.email },
    });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "TempStaff123" } });
    await userEvent.click(screen.getByRole("button", { name: "Log in" }));
    expect(
      await screen.findByRole("heading", { name: "Change your temporary password" }),
    ).toBeInTheDocument();
    await screen.findByLabelText("Current temporary password");
    fireEvent.change(screen.getByLabelText("Current temporary password"), {
      target: { value: "TempStaff123" },
    });
    fireEvent.change(screen.getByLabelText("New password"), { target: { value: "NewStaffPwd1" } });
    fireEvent.change(screen.getByLabelText("Confirm new password"), {
      target: { value: "NewStaffPwd1" },
    });
    await userEvent.click(screen.getByRole("button", { name: "Change password" }));
    expect(await screen.findByRole("heading", { name: "Password changed" })).toBeInTheDocument();
    const call = fetch.mock.calls.find(([path]) => path.endsWith("/auth/change-password"));
    expect(call).toBeDefined();
    const options = (fetch.mock.calls as unknown as [string, RequestInit][]).find(([path]) =>
      path.endsWith("/auth/change-password"),
    )![1];
    expect(JSON.parse(String(options.body))).toEqual({
      currentPassword: "TempStaff123",
      newPassword: "NewStaffPwd1",
    });
    expect((options.headers as Record<string, string>)["X-CSRF-Token"]).toBe("staff-csrf");
    expect(screen.queryByLabelText("New password")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Continue to login" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(fetch.mock.calls.some(([path]) => path.endsWith("/staff/dashboard"))).toBe(false);
  });
  it("protects direct dashboard URLs while a password change is pending", async () => {
    const fetch = vi.fn().mockResolvedValue(response(pending));
    vi.stubGlobal("fetch", fetch);
    open("/staff/requests");
    expect(
      await screen.findByRole("heading", { name: "Change your temporary password" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("navigation", { name: "Workspace navigation" }),
    ).not.toBeInTheDocument();
    expect(fetch.mock.calls.every(([path]) => path.endsWith("/auth/me"))).toBe(true);
  });
  it("creates staff through the admin form and refreshes the staff list without exposing a password", async () => {
    let created = false;
    const fetch = vi.fn(async (path: string, options?: RequestInit) => {
      if (path.endsWith("/auth/me")) return response(admin);
      if (path.endsWith("/admin/dashboard"))
        return response({ user: admin.user, message: "Admin" });
      if (path.includes("/admin/accounts"))
        return response({
          accounts: created ? [{ ...staffRecord, role: "staff", avatarUrl: null }] : [],
          page: 1,
          hasMore: false,
        });
      if (path.endsWith("/admin/staff") && options?.method === "POST") {
        created = true;
        return response(
          {
            staff: staffRecord,
            delivery: "accepted",
            message: "Credentials email was accepted for sending.",
          },
          201,
        );
      }
      return response({
        staff: staffRecord,
        delivery: "accepted",
        message: "Replacement credentials accepted for sending.",
      });
    });
    vi.stubGlobal("fetch", fetch);
    open("/admin/accounts");
    await userEvent.click(await screen.findByRole("button", { name: "Create staff account" }));
    const dialog = screen.getByRole("dialog", { name: "Create staff account" });
    fireEvent.change(within(dialog).getByLabelText("Full name"), {
      target: { value: staffRecord.fullName },
    });
    fireEvent.change(within(dialog).getByLabelText("Email address"), {
      target: { value: staffRecord.email },
    });
    await userEvent.click(within(dialog).getByRole("button", { name: "Create staff account" }));
    expect(
      await within(dialog).findByText("Credentials email was accepted for sending."),
    ).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Done" }));
    expect(await screen.findByText("New Staff")).toBeInTheDocument();
    const options = fetch.mock.calls.find(
      ([path, options]) => path.endsWith("/admin/staff") && options?.method === "POST",
    )![1]!;
    expect(JSON.parse(String(options.body))).toEqual({
      fullName: staffRecord.fullName,
      email: staffRecord.email,
    });
    expect((options.headers as Record<string, string>)["X-CSRF-Token"]).toBe("admin-csrf");
    await userEvent.click(screen.getByRole("button", { name: "Resend staff credentials" }));
    await waitFor(() => expect(screen.getByRole("button", { name: /Resend in/ })).toBeDisabled());
    expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();
  });
});
