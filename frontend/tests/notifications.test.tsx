import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { NotificationsBell } from "../src/components/notifications/NotificationsBell";
import { response, mount } from "./work.helpers";

const notice = {
  id: "notice-1",
  title: "Your estimate is ready",
  body: "Request AV-000123 has an update.",
  href: "/customer/requests/request-1",
  createdAt: "2026-11-03T10:00:00Z",
  readAt: null,
};
const inbox = {
  userId: "viewer",
  unread: 1,
  notifications: [notice],
  hasMore: false,
  asOf: "2026-11-03T10:01:00.000Z",
};
describe("website notification bell", () => {
  it("shows saved notifications and unread count, and marks one as read with CSRF", async () => {
    let read = false;
    const fetch = vi.fn(async (_path: string, options?: RequestInit) => {
      if (options?.method === "POST") {
        read = true;
        return response({ message: "Read" });
      }
      return response(
        read ? { ...inbox, unread: 0, notifications: [{ ...notice, readAt: inbox.asOf }] } : inbox,
      );
    });
    vi.stubGlobal("fetch", fetch);
    mount("customer", <NotificationsBell userId="viewer" />);
    const bell = await screen.findByRole("button", { name: "Notifications, 1 unread" });
    await userEvent.click(bell);
    expect(screen.getByRole("link", { name: /Your estimate is ready/ })).toHaveAttribute(
      "href",
      notice.href,
    );
    await userEvent.click(screen.getByRole("button", { name: "Mark as read" }));
    await waitFor(() => expect(bell).toHaveAccessibleName("Notifications"));
    const post = fetch.mock.calls.find(([, options]) => options?.method === "POST")!;
    expect(post[0]).toBe("/api/v1/notifications/notice-1/read");
    expect(post[1]?.headers).toMatchObject({ "X-CSRF-Token": "work-csrf" });
    await userEvent.keyboard("{Escape}");
    expect(bell).toHaveFocus();
    expect(screen.queryByRole("region", { name: "Notifications" })).not.toBeInTheDocument();
  });
  it("marks all read only through the cutoff returned with the displayed inbox", async () => {
    const fetch = vi.fn(async (_path: string, options?: RequestInit) =>
      response(options?.method === "POST" ? {} : inbox),
    );
    vi.stubGlobal("fetch", fetch);
    mount("staff", <NotificationsBell userId="viewer" />);
    await userEvent.click(await screen.findByRole("button", { name: "Notifications, 1 unread" }));
    await userEvent.click(screen.getByRole("button", { name: "Mark all read" }));
    const post = fetch.mock.calls.find(([, options]) => options?.method === "POST")!;
    expect(post[0]).toBe("/api/v1/notifications/read-all");
    expect(JSON.parse(String(post[1]?.body))).toEqual({ before: inbox.asOf });
  });
  it("hides another user's notification contents after a session change", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(response({ ...inbox, userId: "someone-else" })),
    );
    mount("customer", <NotificationsBell userId="viewer" />);
    await userEvent.click(screen.getByRole("button", { name: "Notifications" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Your account changed.");
    expect(screen.queryByText(notice.title)).not.toBeInTheDocument();
  });
  it("shows a retry action after a failed inbox request", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        response({ error: { code: "SERVICE_UNAVAILABLE", message: "Try again shortly." } }, 503),
      )
      .mockResolvedValue(response({ ...inbox, unread: 0, notifications: [] }));
    vi.stubGlobal("fetch", fetch);
    mount("customer", <NotificationsBell userId="viewer" />);
    await userEvent.click(screen.getByRole("button", { name: "Notifications" }));
    await userEvent.click(await screen.findByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No notifications yet.")).toBeInTheDocument();
  });
  it("refreshes while visible, pauses in the background, and never requests push permission", async () => {
    vi.useFakeTimers();
    try {
      const fetch = vi.fn().mockResolvedValue(response(inbox)),
        push = vi.fn();
      vi.stubGlobal("fetch", fetch);
      vi.stubGlobal("Notification", push);
      const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
      const view = mount("customer", <NotificationsBell userId="viewer" />);
      await act(async () => {});
      expect(fetch).toHaveBeenCalledTimes(1);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30000);
      });
      expect(fetch).toHaveBeenCalledTimes(2);
      visibility.mockReturnValue("hidden");
      await act(async () => {
        await vi.advanceTimersByTimeAsync(60000);
      });
      expect(fetch).toHaveBeenCalledTimes(2);
      visibility.mockReturnValue("visible");
      await act(async () => {
        fireEvent(window, new Event("focus"));
      });
      expect(fetch).toHaveBeenCalledTimes(3);
      expect(push).not.toHaveBeenCalled();
      view.unmount();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(60000);
      });
      expect(fetch).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });
  it("makes no notification API calls in isolated design previews", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    mount("customer", <NotificationsBell userId="viewer" preview />);
    await userEvent.click(screen.getByRole("button", { name: "Notifications" }));
    expect(screen.getByText("No notifications yet.")).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });
});
