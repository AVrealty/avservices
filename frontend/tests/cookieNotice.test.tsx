import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CookieNotice } from "../src/components/public/CookieNotice";
import { cookieNoticeStorageKey, openCookieNotice } from "../src/utils/cookieNotice";

function Notice() {
  return (
    <MemoryRouter>
      <button onClick={openCookieNotice}>Cookie notice</button>
      <CookieNotice />
    </MemoryRouter>
  );
}

describe("essential cookie notice", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("remembers dismissal across mounts and lets visitors reopen it with focus restored", () => {
    const first = render(<Notice />);
    expect(screen.getByRole("link", { name: "Read our Privacy Policy" })).toHaveAttribute(
      "href",
      "/privacy-policy#cookies-and-location",
    );
    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(localStorage.getItem(cookieNoticeStorageKey)).toBe("acknowledged");
    first.unmount();
    render(<Notice />);
    expect(
      screen.queryByRole("heading", { name: "Cookies on AV Services" }),
    ).not.toBeInTheDocument();
    const reopen = screen.getByRole("button", { name: "Cookie notice" });
    reopen.focus();
    fireEvent.click(reopen);
    expect(screen.getByRole("heading", { name: "Cookies on AV Services" })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(reopen).toHaveFocus();
  });

  it("can be dismissed for the visit when storage is blocked", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("Storage blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("Storage blocked");
    });
    render(<Notice />);
    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(
      screen.queryByRole("heading", { name: "Cookies on AV Services" }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cookie notice" }));
    expect(screen.getByRole("heading", { name: "Cookies on AV Services" })).toBeInTheDocument();
  });
});
