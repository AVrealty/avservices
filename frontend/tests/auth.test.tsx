import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import App from "../src/App";

const user = {
  id: "user-id",
  fullName: "Bidur Siwakoti",
  email: "bidur@av.test",
  phone: null,
  avatarUrl: null,
  role: "technician",
  emailVerified: true,
  technicianStatus: "unverified",
};
const session = { user, csrfToken: "test-csrf", dashboardPath: "/technician/dashboard" };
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
function credentials() {
  fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "bidur@av.test" } });
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "a sufficiently long password" },
  });
}
describe("live auth UI", () => {
  it("keeps a duplicate Google registration on the form and offers Google login", async () => {
    const message =
      "This email is already registered with Google. Use Continue with Google to log in.";
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        response({ error: { code: "EMAIL_REGISTERED_WITH_GOOGLE", message } }, 409),
      )
      .mockResolvedValueOnce(
        response(
          {
            error: {
              code: "GOOGLE_NOT_CONFIGURED",
              message: "Google sign-in is not configured yet.",
            },
          },
          503,
        ),
      );
    vi.stubGlobal("fetch", fetch);
    open("/register");
    fireEvent.change(screen.getByLabelText("Full name"), { target: { value: user.fullName } });
    credentials();
    fireEvent.change(screen.getByLabelText("Confirm password"), {
      target: { value: "a sufficiently long password" },
    });
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByRole("alert")).not.toHaveFocus();
    expect(
      within(screen.getByRole("region", { name: "Notifications" })).getByRole("alert"),
    ).toHaveTextContent(message);
    expect(screen.getByRole("heading", { name: "Create your account." })).toBeInTheDocument();
    expect(screen.queryByLabelText("Verification code")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Log in with Google" }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ intent: "login" });
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Google sign-in is not configured yet.",
    );
  });
  it("explains that an unregistered Google email must create an account first", () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    open("/auth/google/complete?outcome=google_registration_required");
    expect(screen.getByRole("heading", { name: "No account found" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "This Google email is not registered with AV Services yet.",
    );
    expect(screen.getByRole("link", { name: "Create an account" })).toHaveAttribute(
      "href",
      "/register",
    );
    expect(fetch).not.toHaveBeenCalled();
  });
  it("explains that a password-registered email must use password login", () => {
    vi.stubGlobal("fetch", vi.fn());
    open("/auth/google/complete?outcome=google_password_login_required");
    expect(screen.getByRole("heading", { name: "Log in with your password" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "This email is already registered with a password.",
    );
    expect(screen.getByRole("link", { name: "Log in with password" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(screen.queryByLabelText("Verification code")).not.toBeInTheDocument();
  });
  it("does not mislabel an expired OAuth session as an unregistered account", () => {
    vi.stubGlobal("fetch", vi.fn());
    open("/auth/google/complete?outcome=invalid_oauth_state");
    expect(
      screen.getByRole("heading", { name: "Google sign-in session expired" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Try Google sign-in again" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(screen.getByRole("status")).not.toHaveTextContent("not registered");
  });
  it("registers a technician and automatically opens verification with the email filled in", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        response({ message: "Check your email for verification instructions." }, 202),
      );
    vi.stubGlobal("fetch", fetch);
    open("/register");
    await userEvent.click(screen.getByRole("radio", { name: /Technician/ }));
    fireEvent.change(screen.getByLabelText("Full name"), { target: { value: user.fullName } });
    credentials();
    fireEvent.change(await screen.findByLabelText(/Phone number/, {}, { timeout: 5000 }), {
      target: { value: "5125550123" },
    });
    fireEvent.change(screen.getByLabelText("Confirm password"), {
      target: { value: "a sufficiently long password" },
    });
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("heading", { name: "Verify your email" })).toBeInTheDocument();
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toMatchObject({
      role: "technician",
      fullName: user.fullName,
      phone: "+15125550123",
    });
    expect(screen.getByLabelText("Email address")).toHaveValue(user.email);
    expect(screen.getByLabelText("Verification code")).toHaveValue("");
    expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();
    expect(screen.queryByText(/You are authorized/)).not.toBeInTheDocument();
  });
  it("logs in to the website, shows protected technician status, and logs out with CSRF", async () => {
    const fetch = vi.fn(async (path: string, _options?: RequestInit) => {
      expect(_options?.credentials).toBe("include");
      if (path.endsWith("/auth/logout")) return response(null, 204);
      if (path.endsWith("/technician/dashboard"))
        return response({
          user,
          message: "You are authorized as Bidur Siwakoti with role 'technician'.",
          verificationMessage:
            "You are not verified. Staff approval is required before assignments.",
        });
      return response(session);
    });
    vi.stubGlobal("fetch", fetch);
    open("/login");
    credentials();
    await userEvent.click(screen.getByRole("button", { name: "Log in" }));
    await screen.findByRole("button", { name: "Account menu" });
    expect(
      screen.queryByRole("navigation", { name: "Workspace navigation" }),
    ).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("link", { name: "Assigned jobs" }));
    expect(
      await screen.findByRole("heading", { name: "Your account is not verified" }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Account menu" }));
    await userEvent.click(screen.getByRole("button", { name: "Log out" }));
    expect(await screen.findByRole("heading", { name: "Welcome back." })).toBeInTheDocument();
    const logout = fetch.mock.calls.find(([path]) => path.endsWith("/auth/logout"));
    expect(logout).toBeDefined();
    expect((logout?.[1]?.headers as Record<string, string>)["X-CSRF-Token"]).toBe("test-csrf");
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });
  it("redirects a guest away from protected dashboards", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          response({ error: { code: "UNAUTHENTICATED", message: "Log in." } }, 401),
        ),
    );
    open("/staff/dashboard");
    expect(await screen.findByRole("heading", { name: "Welcome back." })).toBeInTheDocument();
    expect(screen.queryByText(/You are authorized/)).not.toBeInTheDocument();
  });
  it("redirects a wrong-role URL to the technician's protected jobs page", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (path: string) =>
        response(
          path.endsWith("/technician/dashboard")
            ? { user, message: "Authorized technician." }
            : session,
        ),
      ),
    );
    open("/admin/dashboard");
    expect(
      await screen.findByRole("heading", { name: "Professional verification" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Assigned jobs" })).toHaveAttribute(
      "href",
      "/technician/jobs",
    );
    expect(screen.queryByRole("link", { name: "Team management" })).not.toBeInTheDocument();
  });
  it("verifies using the email and pasted alphanumeric code, without submitting on page load", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(response({ message: "Email verified. You can now log in." }));
    vi.stubGlobal("fetch", fetch);
    open("/verify-email");
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "bidur@av.test" },
    });
    fireEvent.change(screen.getByLabelText("Verification code"), { target: { value: "ab2cd3ef" } });
    expect(screen.getByLabelText("Verification code")).toHaveValue("AB2CD3EF");
    await userEvent.click(screen.getByRole("button", { name: "Verify email" }));
    expect(await screen.findByRole("heading", { name: "Email verified" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Your email address has been verified. You can now log in to your account.",
    );
    expect(screen.queryByText(/Enter the 8-character code sent/)).not.toBeInTheDocument();
    expect(
      screen.queryByText("Email verification does not approve a technician account."),
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Verification code")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Continue to login" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({
      email: "bidur@av.test",
      code: "AB2CD3EF",
    });
  });
  it("resends using only the email and starts a visible cooldown", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(response({ message: "Check your email for a verification code." }, 202));
    vi.stubGlobal("fetch", fetch);
    open("/verify-email");
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "bidur@av.test" },
    });
    await userEvent.click(screen.getByRole("button", { name: "Send a new code" }));
    expect(await screen.findByRole("button", { name: /Resend code in/ })).toBeDisabled();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ email: "bidur@av.test" });
  });
  it("opens the signed-in website after Google sign-in without showing code entry", async () => {
    const fetch = vi.fn(async (path: string) =>
      response(
        path.endsWith("/technician/dashboard")
          ? {
              user,
              message: "You are authorized as Bidur Siwakoti with role 'technician'.",
              verificationMessage:
                "You are not verified. Staff approval is required before assignments.",
            }
          : session,
      ),
    );
    vi.stubGlobal("fetch", fetch);
    open("/auth/google/complete?outcome=success");
    await screen.findByRole("button", { name: "Account menu" });
    expect(screen.queryByLabelText("Verification code")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Assigned jobs" })).toHaveAttribute(
      "href",
      "/technician/jobs",
    );
    expect(fetch.mock.calls.every(([path]) => !path.includes("verify-email"))).toBe(true);
  });
  it("offers resend after an unverified email login response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        response(
          {
            error: {
              code: "EMAIL_NOT_VERIFIED",
              message: "Verify your email before signing in.",
            },
          },
          403,
        ),
      ),
    );
    open("/login");
    credentials();
    await userEvent.click(screen.getByRole("button", { name: "Log in" }));
    expect(
      await screen.findByRole("link", { name: "Enter verification code" }),
    ).toBeInTheDocument();
  });
  it("warns before external Google navigation can clear the service draft", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    open("/register?intent=service-request&redirect=%2Frequest-service");
    await userEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
    expect(
      screen.getByText(/Your current service request details and attachments will be cleared/),
    ).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });
  it("shows retry guidance for network failure without granting dashboard access", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    open("/customer/dashboard");
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Unable to reach the service"),
    );
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(screen.queryByText(/You are authorized/)).not.toBeInTheDocument();
  });
});
