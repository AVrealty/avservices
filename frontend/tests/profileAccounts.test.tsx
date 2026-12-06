import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import App from "../src/App";

const user = {
  id: "user-id",
  fullName: "Original Name",
  email: "user@example.test",
  phone: null as string | null,
  avatarUrl: null as string | null,
  role: "customer",
  emailVerified: true,
};
const account = {
  ...user,
  id: "11111111-1111-4111-8111-111111111111",
  fullName: "Example Technician",
  role: "technician",
  phone: "+1 512 555 0199",
  accountStatus: "active",
  createdAt: "2026-11-01T10:00:00Z",
  lastLoginAt: null,
  emailVerifiedAt: "2026-11-01T10:00:00Z",
  emailVerificationRequired: true,
  technicianStatus: "unverified",
  mustChangePassword: false,
};
function response(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}
function open(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}
describe("profile editing", () => {
  it.each(["customer", "technician", "staff", "admin"])(
    "updates %s name and phone immediately across the workspace",
    async (role) => {
      let current = { ...user, role };
      const fetch = vi.fn(async (path: string, options?: RequestInit) => {
        if (path.endsWith("/auth/me")) return response({ user: current, csrfToken: "csrf" });
        if (path.endsWith("/profile")) {
          current = { ...current, ...JSON.parse(String(options?.body)) };
          return response({ user: current, message: "Your profile has been updated." });
        }
        if (path.endsWith("/admin/overview"))
          return response({ staff: 1, total: 4, active: 4, suspended: 0 });
        return response({ user: current, message: "Account access" });
      });
      vi.stubGlobal("fetch", fetch);
      open(`/${role}/profile`);
      fireEvent.change(await screen.findByLabelText("Full name", {}, { timeout: 5000 }), {
        target: { value: "Updated Member" },
      });
      fireEvent.change(screen.getByLabelText(/Phone number/), {
        target: { value: "+1 512 555 0188" },
      });
      await userEvent.click(screen.getByRole("button", { name: "Save profile" }));
      expect(await screen.findByRole("heading", { name: "Updated Member" })).toBeInTheDocument();
      expect(screen.getByRole("progressbar", { name: "Profile completion" })).toHaveAttribute(
        "value",
        "2",
      );
      const post = fetch.mock.calls.find(([path]) => path.endsWith("/profile"))![1]!;
      expect((post.headers as Record<string, string>)["X-CSRF-Token"]).toBe("csrf");
      expect(JSON.parse(String(post.body))).toEqual({
        fullName: "Updated Member",
        phone: "+15125550188",
        ...(role === "customer" ? { secondaryPhone: null } : {}),
      });
      expect(screen.queryByRole("textbox", { name: "Email address" })).not.toBeInTheDocument();
      if (role === "customer") {
        await userEvent.click(screen.getByRole("button", { name: "Account menu" }));
        expect(screen.getByText("Updated Member", { selector: "p" })).toBeInTheDocument();
        const nav = screen.getByRole("navigation", { name: "Main navigation" });
        await userEvent.click(within(nav).getByRole("link", { name: "My requests" }));
        expect(await screen.findByRole("heading", { name: "My requests" })).toBeInTheDocument();
      } else if (role === "technician") {
        await userEvent.click(screen.getByRole("button", { name: "Account menu" }));
        expect(screen.getByText("Updated Member", { selector: "p" })).toBeInTheDocument();
        const nav = screen.getByRole("navigation", { name: "Main navigation" });
        await userEvent.click(within(nav).getByRole("link", { name: "Assigned jobs" }));
        expect(
          await screen.findByRole("heading", { name: "Professional verification" }),
        ).toBeInTheDocument();
      } else {
        const nav = screen.getByRole("navigation", { name: "Workspace navigation" });
        await userEvent.click(within(nav).getByRole("link", { name: "Overview" }));
        expect(
          await screen.findByRole("heading", { name: "Good to see you, Updated." }),
        ).toBeInTheDocument();
      }
    },
  );
  it("uploads binary only to the protected image endpoint and updates/removes the avatar", async () => {
    let current = { ...user, phone: "+1 512 555 0188" };
    const fetch = vi.fn(async (path: string) => {
      if (path.endsWith("/auth/me")) return response({ user: current, csrfToken: "csrf" });
      if (path.endsWith("/profile/avatar")) {
        current = {
          ...current,
          avatarUrl: "https://res.cloudinary.com/test/image/upload/new-photo",
        };
        return response({ user: current, message: "Picture updated." });
      }
      if (path.endsWith("/profile/avatar/remove")) {
        current = { ...current, avatarUrl: null };
        return response({ user: current, message: "Picture removed." });
      }
      return response({ user: current, message: "Account access" });
    });
    vi.stubGlobal("fetch", fetch);
    open("/customer/profile");
    const file = new File(["image content"], "profile.png", { type: "image/png" });
    await userEvent.upload(await screen.findByLabelText("Choose profile picture"), file);
    await userEvent.click(screen.getByRole("button", { name: "Upload picture" }));
    expect(await screen.findByText("Picture updated.")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Profile completion" })).toHaveAttribute(
      "value",
      "3",
    );
    const call = (fetch.mock.calls as unknown as [string, RequestInit][]).find(([path]) =>
      path.endsWith("/profile/avatar"),
    )!;
    expect(call[1].body).toBe(file);
    expect((call[1].headers as Record<string, string>)["Content-Type"]).toBe("image/png");
    expect((call[1].headers as Record<string, string>)["X-CSRF-Token"]).toBe("csrf");
    await userEvent.click(screen.getByRole("button", { name: "Remove picture" }));
    expect(await screen.findByText("Picture removed.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove picture" })).not.toBeInTheDocument();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });
  it("rejects an unsupported picture before uploading and preserves fields on API failure", async () => {
    const fetch = vi.fn(async (path: string) =>
      path.endsWith("/profile")
        ? response(
            { error: { code: "VALIDATION_ERROR", message: "Include your country code." } },
            400,
          )
        : response(
            path.endsWith("/auth/me")
              ? { user, csrfToken: "csrf" }
              : { user, message: "Account access" },
          ),
    );
    vi.stubGlobal("fetch", fetch);
    open("/customer/profile");
    await userEvent
      .setup({ applyAccept: false })
      .upload(
        await screen.findByLabelText("Choose profile picture"),
        new File(["<svg/>"], "bad.svg", { type: "image/svg+xml" }),
      );
    expect(await screen.findByRole("alert")).toHaveTextContent("Choose a JPG, PNG, or WebP");
    expect(screen.getByRole("button", { name: "Upload picture" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "Unsaved Draft" } });
    await userEvent.click(screen.getByRole("button", { name: "Save profile" }));
    expect(await screen.findByText("Include your country code.")).toBeInTheDocument();
    expect(screen.getByLabelText("Full name")).toHaveValue("Unsaved Draft");
    expect(screen.getByRole("heading", { name: "Original Name" })).toBeInTheDocument();
    expect(fetch.mock.calls.some(([path]) => path.endsWith("/profile/avatar"))).toBe(false);
  });
});
describe("real admin overview and accounts", () => {
  it("loads server counts, filters by the clicked card, and opens account details", async () => {
    const admin = { ...user, role: "admin" };
    const fetch = vi.fn(async (path: string) => {
      if (path.endsWith("/auth/me")) return response({ user: admin, csrfToken: "csrf" });
      if (path.endsWith("/admin/dashboard")) return response({ user: admin, message: "Admin" });
      if (path.endsWith("/admin/overview"))
        return response({ staff: 2, total: 11, active: 9, suspended: 2 });
      if (path.endsWith(`/admin/accounts/${account.id}`)) return response({ account });
      return response({ accounts: [account], page: 1, hasMore: false });
    });
    vi.stubGlobal("fetch", fetch);
    open("/admin/dashboard");
    const cards = await screen.findByLabelText("Account overview");
    await waitFor(() =>
      expect(within(cards).getByRole("link", { name: /^User accounts/ })).toHaveTextContent("11"),
    );
    await userEvent.click(within(cards).getByRole("link", { name: /^Staff accounts/ }));
    expect(await screen.findByRole("combobox", { name: "Filter account role" })).toHaveValue(
      "staff",
    );
    expect(fetch.mock.calls.some(([path]) => path.endsWith("/admin/accounts?role=staff"))).toBe(
      true,
    );
    await userEvent.selectOptions(
      screen.getByRole("combobox", { name: "Filter account role" }),
      "technician",
    );
    await userEvent.click(await screen.findByRole("button", { name: "View Example Technician" }));
    const dialog = await screen.findByRole("dialog", { name: "Example Technician" });
    expect(within(dialog).getByText("+1 512 555 0199")).toBeInTheDocument();
    expect(within(dialog).getByText("Professional verification")).toBeInTheDocument();
    expect(within(dialog).queryByText("passwordHash")).not.toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Close account details" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
  it("offers retry instead of displaying fabricated zero counts", async () => {
    let failed = true;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (path: string) => {
        if (path.endsWith("/auth/me"))
          return response({ user: { ...user, role: "admin" }, csrfToken: "csrf" });
        if (path.endsWith("/admin/overview")) {
          if (failed)
            return response(
              { error: { code: "SERVICE_UNAVAILABLE", message: "Counts are unavailable." } },
              503,
            );
          return response({ staff: 0, total: 1, active: 1, suspended: 0 });
        }
        return response({ user: { ...user, role: "admin" }, message: "Admin" });
      }),
    );
    open("/admin/dashboard");
    expect(await screen.findByRole("alert")).toHaveTextContent("Counts are unavailable.");
    expect(
      within(screen.getByLabelText("Account overview")).getByRole("link", {
        name: /^Staff accounts/,
      }),
    ).toHaveTextContent("—");
    failed = false;
    await userEvent.click(screen.getByRole("button", { name: "Retry account counts" }));
    await waitFor(() =>
      expect(
        within(screen.getByLabelText("Account overview")).getByRole("link", {
          name: /^Staff accounts/,
        }),
      ).toHaveTextContent("0"),
    );
  });
});

describe("admin deletion confirmation", () => {
  it("requires the account email, supports cancel, and refreshes the directory and counts", async () => {
    const admin = { ...user, role: "admin" };
    let deleted = false;
    const fetch = vi.fn(async (path: string) => {
      if (path.endsWith("/auth/me")) return response({ user: admin, csrfToken: "csrf" });
      if (path.endsWith("/admin/dashboard")) return response({ user: admin, message: "Admin" });
      if (path.endsWith("/admin/overview"))
        return response({
          staff: 0,
          total: deleted ? 1 : 2,
          active: deleted ? 1 : 2,
          suspended: 0,
        });
      if (path.endsWith(`/admin/accounts/${account.id}/delete`)) {
        deleted = true;
        return response({ message: "The account has been permanently deleted." });
      }
      if (path.endsWith(`/admin/accounts/${account.id}`)) return response({ account });
      return response({ accounts: deleted ? [] : [account], page: 1, hasMore: false });
    });
    vi.stubGlobal("fetch", fetch);
    open("/admin/accounts");
    await userEvent.click(await screen.findByRole("button", { name: "View Example Technician" }));
    const dialog = await screen.findByRole("dialog", { name: "Example Technician" });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Delete account", exact: true }),
    );
    expect(
      within(dialog).getByRole("button", { name: "Permanently delete account" }),
    ).toBeDisabled();
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel deletion" }));
    expect(fetch.mock.calls.some(([path]) => path.endsWith("/delete"))).toBe(false);
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Delete account", exact: true }),
    );
    const input = within(dialog).getByLabelText(`Type ${account.email} to confirm`);
    fireEvent.change(input, { target: { value: "wrong@example.test" } });
    expect(
      within(dialog).getByRole("button", { name: "Permanently delete account" }),
    ).toBeDisabled();
    fireEvent.change(input, { target: { value: account.email } });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Permanently delete account" }),
    );
    expect(
      await screen.findByText("The account has been permanently deleted."),
    ).toBeInTheDocument();
    expect(await screen.findByText("No matching accounts")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const call = (fetch.mock.calls as unknown as [string, RequestInit][]).find(([path]) =>
      path.endsWith("/delete"),
    )!;
    expect(call[1].method).toBe("POST");
    expect(JSON.parse(String(call[1].body))).toEqual({ confirmationEmail: account.email });
    expect((call[1].headers as Record<string, string>)["X-CSRF-Token"]).toBe("csrf");
    await userEvent.click(
      within(screen.getByRole("navigation", { name: "Workspace navigation" })).getByRole("link", {
        name: "Overview",
      }),
    );
    const cards = await screen.findByLabelText("Account overview");
    await waitFor(() =>
      expect(within(cards).getByRole("link", { name: /^User accounts/ })).toHaveTextContent("1"),
    );
  });
  it("keeps confirmation open and preserves the account when deletion is rejected", async () => {
    const fetch = vi.fn(async (path: string) => {
      if (path.endsWith("/auth/me"))
        return response({ user: { ...user, role: "admin" }, csrfToken: "csrf" });
      if (path.endsWith("/delete"))
        return response(
          {
            error: {
              code: "ACCOUNT_HAS_DEPENDENCIES",
              message: "Review related records before deletion.",
            },
          },
          409,
        );
      if (path.endsWith(`/admin/accounts/${account.id}`)) return response({ account });
      if (path.endsWith("/admin/dashboard"))
        return response({ user: { ...user, role: "admin" }, message: "Admin" });
      return response({ accounts: [account], page: 1, hasMore: false });
    });
    vi.stubGlobal("fetch", fetch);
    open("/admin/accounts");
    await userEvent.click(await screen.findByRole("button", { name: "View Example Technician" }));
    const dialog = await screen.findByRole("dialog", { name: "Example Technician" });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Delete account", exact: true }),
    );
    fireEvent.change(within(dialog).getByLabelText(`Type ${account.email} to confirm`), {
      target: { value: account.email },
    });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Permanently delete account" }),
    );
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Review related records before deletion.",
    );
    expect(within(dialog).getByLabelText(`Type ${account.email} to confirm`)).toHaveValue(
      account.email,
    );
    expect(screen.getByRole("button", { name: "View Example Technician" })).toBeInTheDocument();
  });
  it("does not offer deletion of the signed-in admin's own account", async () => {
    const self = { ...account, role: "admin" };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (path: string) => {
        if (path.endsWith("/auth/me")) return response({ user: self, csrfToken: "csrf" });
        if (path.endsWith(`/admin/accounts/${account.id}`)) return response({ account: self });
        if (path.endsWith("/admin/dashboard")) return response({ user: self, message: "Admin" });
        return response({ accounts: [self], page: 1, hasMore: false });
      }),
    );
    open("/admin/accounts");
    await userEvent.click(await screen.findByRole("button", { name: "View Example Technician" }));
    const dialog = await screen.findByRole("dialog", { name: "Example Technician" });
    expect(
      within(dialog).getByText("You cannot delete your own admin account."),
    ).toBeInTheDocument();
    expect(
      within(dialog).queryByRole("button", { name: "Delete account", exact: true }),
    ).not.toBeInTheDocument();
  });
});

describe("admin account status controls", () => {
  it.each(["suspended", "deactivated", "active"] as const)(
    "confirms %s access and hides inactive accounts unless requested",
    async (status) => {
      const admin = { ...user, role: "admin" };
      let current = { ...account, accountStatus: status === "active" ? "suspended" : "active" };
      const fetch = vi.fn(async (path: string, options?: RequestInit) => {
        if (path.endsWith("/auth/me")) return response({ user: admin, csrfToken: "csrf" });
        if (path.endsWith("/admin/dashboard")) return response({ user: admin, message: "Admin" });
        if (path.endsWith(`/admin/accounts/${account.id}/status`)) {
          current = { ...current, accountStatus: JSON.parse(String(options?.body)).status };
          return response({ account: current, message: "Account status updated." });
        }
        if (path.endsWith(`/admin/accounts/${account.id}`)) return response({ account: current });
        const show = path.includes("includeInactive=true") || current.accountStatus === "active";
        return response({ accounts: show ? [current] : [], page: 1, hasMore: false });
      });
      vi.stubGlobal("fetch", fetch);
      open("/admin/accounts");
      const checkbox = await screen.findByRole("checkbox", {
        name: "Show suspended and deactivated accounts",
      });
      expect(checkbox).not.toBeChecked();
      if (status === "active") {
        expect(await screen.findByText("No matching accounts")).toBeInTheDocument();
        await userEvent.click(checkbox);
      }
      await userEvent.click(await screen.findByRole("button", { name: "View Example Technician" }));
      const dialog = await screen.findByRole("dialog", { name: "Example Technician" });
      await userEvent.selectOptions(
        within(dialog).getByRole("combobox", { name: "Account status" }),
        status,
      );
      await userEvent.click(within(dialog).getByRole("button", { name: "Review status change" }));
      const label =
        status === "active" ? "restore" : status === "suspended" ? "suspend" : "deactivate";
      expect(
        within(dialog).getByText(
          status === "active"
            ? /Previous sessions remain revoked/
            : /blocks sign-in until an admin restores access/,
        ),
      ).toBeInTheDocument();
      await userEvent.click(
        within(dialog).getByRole("button", { name: `Confirm ${label} account` }),
      );
      expect(await screen.findByText("Account status updated.")).toBeInTheDocument();
      const call = fetch.mock.calls.find(([path]) => path.endsWith("/status"))![1]!;
      expect(JSON.parse(String(call.body))).toEqual({ status, confirmationEmail: account.email });
      expect((call.headers as Record<string, string>)["X-CSRF-Token"]).toBe("csrf");
      if (status !== "active") {
        expect(await screen.findByText("No matching accounts")).toBeInTheDocument();
        await userEvent.click(checkbox);
        expect(
          await screen.findByRole("button", { name: "View Example Technician" }),
        ).toBeInTheDocument();
        expect(
          fetch.mock.calls.some(([path]) => path.endsWith("/admin/accounts?includeInactive=true")),
        ).toBe(true);
        await userEvent.click(checkbox);
        expect(await screen.findByText("No matching accounts")).toBeInTheDocument();
      }
    },
  );
});
