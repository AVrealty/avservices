import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import App from "../src/App";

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
function newPassword(value = "a sufficiently long new password") {
  fireEvent.change(screen.getByLabelText("Reset code"), { target: { value: "ab2cd3ef" } });
  fireEvent.change(screen.getByLabelText("New password"), { target: { value } });
  fireEvent.change(screen.getByLabelText("Confirm new password"), { target: { value } });
}
describe("password recovery", () => {
  it("opens from login, sends a code, resets the password, and offers login", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        response(
          { message: "If your account is eligible, check your email for a reset code." },
          202,
        ),
      )
      .mockResolvedValueOnce(
        response({ message: "Your password has been reset. Log in with your new password." }),
      );
    vi.stubGlobal("fetch", fetch);
    open("/login");
    await userEvent.click(screen.getByRole("link", { name: "Forgot password?" }));
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "BIDUR@av.test" },
    });
    await userEvent.click(screen.getByRole("button", { name: "Send reset code" }));
    expect(
      await screen.findByRole("heading", { name: "Choose a new password" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Email address")).toHaveValue("bidur@av.test");
    newPassword();
    await userEvent.click(screen.getByRole("button", { name: "Reset password" }));
    expect(await screen.findByRole("heading", { name: "Password reset" })).toBeInTheDocument();
    expect(
      screen
        .getByText("Your password has been reset. Log in with your new password.")
        .closest('[role="status"]'),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("New password")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Continue to login" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ email: "bidur@av.test" });
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({
      email: "bidur@av.test",
      code: "AB2CD3EF",
      password: "a sufficiently long new password",
    });
  });
  it("shows an invalid-code toast without moving focus and offers a replacement", async () => {
    const fetch = vi.fn().mockResolvedValue(
      response(
        {
          error: {
            code: "INVALID_RESET_CODE",
            message: "The reset code is expired or already used.",
          },
        },
        400,
      ),
    );
    vi.stubGlobal("fetch", fetch);
    open("/reset-password");
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "bidur@av.test" },
    });
    newPassword();
    await userEvent.click(screen.getByRole("button", { name: "Reset password" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The reset code is expired or already used.",
    );
    expect(screen.getByRole("alert")).not.toHaveFocus();
    await userEvent.click(screen.getByRole("link", { name: "Request a new code" }));
    expect(screen.getByLabelText("Email address")).toHaveValue("bidur@av.test");
    expect(screen.queryByLabelText("Reset code")).not.toBeInTheDocument();
  });
  it("requires matching passwords before submitting", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    open("/reset-password");
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "bidur@av.test" },
    });
    newPassword();
    fireEvent.change(screen.getByLabelText("Confirm new password"), {
      target: { value: "a different sufficiently long password" },
    });
    await userEvent.click(screen.getByRole("button", { name: "Reset password" }));
    expect(screen.getByLabelText("Confirm new password")).toBeInvalid();
    expect(fetch).not.toHaveBeenCalled();
  });
});
