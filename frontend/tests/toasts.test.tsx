import { StrictMode } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthNotice } from "../src/components/auth/AuthNotice";
import { ToastProvider } from "../src/components/notifications/ToastProvider";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("toast notifications", () => {
  it("stacks colored feedback without changing focus or scrolling in Strict Mode", () => {
    render(
      <StrictMode>
        <ToastProvider>
          <input aria-label="Service description" autoFocus />
          <AuthNotice tone="success" message="Profile saved." autoFocus />
          <AuthNotice tone="error" message="The request could not be saved." autoFocus />
          <AuthNotice tone="warning" message="Some parts are still needed." />
        </ToastProvider>
      </StrictMode>,
    );
    const region = screen.getByRole("region", { name: "Notifications" });
    expect(within(region).getAllByRole("status")).toHaveLength(2);
    expect(within(region).getByRole("alert")).toHaveAttribute("data-tone", "error");
    expect(screen.getByText("Profile saved.").closest("[data-tone]")).toHaveClass("text-green-950");
    expect(screen.getByText("Some parts are still needed.").closest("[data-tone]")).toHaveClass(
      "text-orange-950",
    );
    expect(screen.getByLabelText("Service description")).toHaveFocus();
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss error notification" }));
    expect(screen.queryByText("The request could not be saved.")).not.toBeInTheDocument();
  });

  it.each(["success", "error", "warning"] as const)(
    "dismisses %s feedback after exactly two seconds even while hovered or focused",
    (tone) => {
      vi.useFakeTimers();
      render(
        <ToastProvider>
          <AuthNotice tone={tone} message="Saved." />
        </ToastProvider>,
      );
      const toast = screen.getByRole(tone === "error" ? "alert" : "status");
      act(() => vi.advanceTimersByTime(1000));
      fireEvent.mouseEnter(toast);
      fireEvent.focus(screen.getByRole("button", { name: `Dismiss ${tone} notification` }));
      act(() => vi.advanceTimersByTime(999));
      expect(screen.getByText("Saved.")).toBeInTheDocument();
      act(() => vi.advanceTimersByTime(1));
      expect(screen.queryByText("Saved.")).not.toBeInTheDocument();
    },
  );

  it("keeps recovery controls on the page after an error toast expires until the operation resolves", () => {
    vi.useFakeTimers();
    const retry = vi.fn();
    const view = render(
      <ToastProvider>
        <AuthNotice tone="error" message="Confirm whether the update was saved.">
          <button onClick={retry}>Retry update</button>
        </AuthNotice>
      </ToastProvider>,
    );
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.queryByRole("region", { name: "Notifications" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry update" }));
    expect(retry).toHaveBeenCalledOnce();
    view.rerender(
      <ToastProvider>
        <AuthNotice tone="success" message="Update saved." />
      </ToastProvider>,
    );
    expect(screen.queryByText("Confirm whether the update was saved.")).not.toBeInTheDocument();
    expect(screen.getByText("Update saved.")).toBeInTheDocument();
  });

  it("preserves success feedback across page changes, then dismisses it", () => {
    vi.useFakeTimers();
    const view = render(
      <ToastProvider>
        <AuthNotice tone="success" message="Request submitted." />
      </ToastProvider>,
    );
    view.rerender(
      <ToastProvider>
        <h1>Request details</h1>
      </ToastProvider>,
    );
    expect(screen.getByText("Request submitted.")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.queryByRole("region", { name: "Notifications" })).not.toBeInTheDocument();
  });

  it("keeps confirmation prompts inline and available until the user decides", () => {
    vi.useFakeTimers();
    render(
      <ToastProvider>
        <section aria-label="Assignment controls">
          <AuthNotice inline tone="warning" message="End this assignment?">
            <button>Confirm end assignment</button>
          </AuthNotice>
        </section>
      </ToastProvider>,
    );
    act(() => vi.advanceTimersByTime(60000));
    expect(
      within(screen.getByRole("region", { name: "Assignment controls" })).getByText(
        "End this assignment?",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Notifications" })).not.toBeInTheDocument();
  });

  it("shows feedback inside an open modal and retains success when the modal closes", async () => {
    const view = render(
      <ToastProvider>
        <dialog open aria-label="Staff account">
          <AuthNotice tone="success" message="Staff account created." />
        </dialog>
      </ToastProvider>,
    );
    expect(
      within(screen.getByRole("dialog")).getByRole("region", { name: "Notifications" }),
    ).toBeInTheDocument();
    view.rerender(
      <ToastProvider>
        <h1>Accounts</h1>
      </ToastProvider>,
    );
    await waitFor(() => expect(screen.getByText("Staff account created.")).toBeInTheDocument());
    expect(screen.getByRole("region", { name: "Notifications" }).parentElement).toBe(document.body);
  });
});
