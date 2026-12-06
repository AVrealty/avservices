import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/App";
import {
  MAX_IMAGE_BYTES,
  MAX_TOTAL_BYTES,
  MAX_VIDEO_BYTES,
  validateRequestMedia,
} from "../src/utils/serviceRequestMedia";
import { isServiceRequestAuthFlow } from "../src/utils/serviceRequestFlow";
import type { RequestAttachment } from "../src/types/serviceRequest";
import { services } from "../src/content/site";

function stubFetch(handler: typeof fetch) {
  vi.stubGlobal("fetch", (path: string, options: RequestInit) =>
    path === "/api/v1/services"
      ? Promise.resolve(response({ services: services.map(({ id, name }) => ({ id, name })) }))
      : handler(path, options),
  );
}

function openPage(path = "/request-service") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

function response(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}
const guestResponse = () =>
  response({ error: { code: "UNAUTHENTICATED", message: "Log in." } }, 401);
const customer = {
  id: "customer-id",
  fullName: "Bidur Siwakoti",
  email: "bidur@av.test",
  phone: null,
  avatarUrl: null,
  role: "customer",
  emailVerified: true,
};
beforeEach(() => {
  stubFetch(vi.fn().mockImplementation(async () => guestResponse()));
});

function completeRequiredFields() {
  fireEvent.click(screen.getByRole("button", { name: "Service types" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Plumbing" }));
  fireEvent.click(screen.getByRole("button", { name: "Done" }));
  fireEvent.change(screen.getByLabelText(/What needs attention/), {
    target: { value: "The kitchen tap leaks whenever it is turned off." },
  });
  fireEvent.change(screen.getByLabelText(/Street address/), {
    target: { value: "123 Example Street" },
  });
  fireEvent.change(screen.getByLabelText(/^City/), { target: { value: "San Antonio" } });
  fireEvent.change(screen.getByLabelText(/ZIP code/), { target: { value: "78253" } });
}

function selectPropertyLocation() {
  fireEvent.click(screen.getByText("Enter coordinates manually"));
  fireEvent.change(screen.getByLabelText("Latitude"), { target: { value: "29.4241" } });
  fireEvent.change(screen.getByLabelText("Longitude"), { target: { value: "-98.4936" } });
  fireEvent.click(screen.getByRole("button", { name: "Set location" }));
}

function file(name: string, type: string, size = 10) {
  const result = new File(["example"], name, { type, lastModified: 1 });
  Object.defineProperty(result, "size", { value: size });
  return result;
}

describe("request media validation", () => {
  it("accepts supported images and videos", () => {
    const result = validateRequestMedia(
      [file("tap.jpg", "image/jpeg"), file("leak.mp4", "video/mp4")],
      [],
    );
    expect(result.accepted.map((item) => item.kind)).toEqual(["image", "video"]);
    expect(result.errors).toEqual([]);
  });

  it("rejects unsupported, mismatched, and empty files", () => {
    const result = validateRequestMedia(
      [
        file("script.svg", "image/svg+xml"),
        file("wrong.jpg", "video/mp4"),
        file("empty.png", "image/png", 0),
      ],
      [],
    );
    expect(result.accepted).toHaveLength(0);
    expect(result.errors).toHaveLength(3);
  });

  it("enforces separate image and video limits", () => {
    const result = validateRequestMedia(
      [
        file("large.jpg", "image/jpeg", MAX_IMAGE_BYTES + 1),
        file("large.mov", "video/quicktime", MAX_VIDEO_BYTES + 1),
      ],
      [],
    );
    expect(result.accepted).toHaveLength(0);
    expect(result.errors.join(" ")).toContain("20 MB");
    expect(result.errors.join(" ")).toContain("200 MB");
  });

  it("enforces the file count and combined byte limit", () => {
    const count = validateRequestMedia(
      Array.from({ length: 7 }, (_, i) => file(`image-${i}.png`, "image/png")),
      [],
    );
    expect(count.accepted).toHaveLength(6);
    expect(count.errors).toHaveLength(1);
    const total = validateRequestMedia(
      Array.from({ length: 6 }, (_, i) => file(`video-${i}.mp4`, "video/mp4", MAX_VIDEO_BYTES)),
      [],
    );
    expect(total.accepted).toHaveLength(6);
    expect(total.accepted.reduce((sum, item) => sum + item.file.size, 0)).toBe(MAX_TOTAL_BYTES);
    expect(total.errors).toEqual([]);
  });

  it("rejects duplicates already attached or selected in the same batch", () => {
    const selected = file("tap.jpg", "image/jpeg");
    const existing: RequestAttachment[] = [{ id: "one", file: selected, kind: "image" }];
    expect(validateRequestMedia([selected], existing).accepted).toHaveLength(0);
    expect(validateRequestMedia([selected, selected], []).accepted).toHaveLength(1);
  });
});

describe("service request account handoff", () => {
  it("recognizes a customer session after loading the page without signup prompts or a ticket POST", async () => {
    const fetch = vi.fn().mockResolvedValue(response({ user: customer, csrfToken: "test" }));
    stubFetch(fetch);
    openPage();
    expect(await screen.findByRole("link", { name: "View my requests" })).toBeInTheDocument();
    expect(screen.queryByText(/Signed in as/)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Create an account" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Log in to continue" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View my requests" })).toHaveAttribute(
      "href",
      "/customer/requests",
    );
    expect(screen.getByRole("button", { name: "Submit request" })).toBeEnabled();
    completeRequiredFields();
    selectPropertyLocation();
    expect(screen.getByLabelText(/What needs attention/)).toHaveValue(
      "The kitchen tap leaks whenever it is turned off.",
    );
    expect(
      fetch.mock.calls.filter(([path]) => !String(path).includes("/notifications")),
    ).toHaveLength(1);
    expect(fetch.mock.calls[0][0]).toBe("/api/v1/auth/me");
    expect(fetch.mock.calls[0][1].method).toBe("GET");
  });

  it("does not show guest prompts while the session is loading", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise(() => {})),
    );
    openPage();
    expect(screen.getByRole("button", { name: "Checking account…" })).toBeDisabled();
    expect(screen.queryByRole("link", { name: "Create an account" })).not.toBeInTheDocument();
  });

  it("explains a non-customer role without treating the user as a guest", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(response({ user: { ...customer, role: "technician" } })),
    );
    openPage();
    expect(
      await screen.findByText("Signed in as Bidur Siwakoti (technician)."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View assigned jobs" })).toHaveAttribute(
      "href",
      "/technician/jobs",
    );
    expect(screen.getByRole("button", { name: "Submit request" })).toBeDisabled();
    expect(screen.queryByRole("link", { name: "Create an account" })).not.toBeInTheDocument();
  });

  it("keeps the draft on a session-check failure and recovers with retry", async () => {
    const fetch = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce(response({ user: customer }));
    stubFetch(fetch);
    openPage();
    completeRequiredFields();
    expect(
      (await screen.findByText(/Unable to reach the service/)).closest('[role="alert"]'),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Create an account" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Check account again" }));
    expect(await screen.findByRole("link", { name: "View my requests" })).toBeInTheDocument();
    expect(screen.getByLabelText(/Street address/)).toHaveValue("123 Example Street");
  });
  it("opens the form from Request a service and lists the ten defined categories", async () => {
    const user = userEvent.setup();
    openPage("/");
    const actions = within(screen.getByRole("main")).getAllByRole("link", {
      name: "Request a service",
    });
    actions.forEach((action) => expect(action).toHaveAttribute("href", "/request-service"));
    await user.click(actions[0]);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Tell us what needs fixing.",
    );
    await user.click(screen.getByRole("button", { name: "Service types" }));
    const dropdown = screen.getByRole("dialog", { name: "Choose service types" });
    expect(within(dropdown).getAllByRole("checkbox")).toHaveLength(10);
    expect(within(dropdown).getByRole("checkbox", { name: "Plumbing" })).toBeInTheDocument();
    expect(
      within(dropdown).getByRole("checkbox", { name: "Appliance Repair" }),
    ).toBeInTheDocument();
  });

  it("requires the issue and address before the form continues", async () => {
    const user = userEvent.setup();
    openPage();
    await user.click(await screen.findByRole("button", { name: "Create account to submit" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Tell us what needs fixing.",
    );
    expect(screen.getByLabelText(/What needs attention/)).toBeInvalid();
  });

  it("requires at least one selected service type with the common description", async () => {
    openPage();
    completeRequiredFields();
    selectPropertyLocation();
    await userEvent.click(screen.getByRole("button", { name: "Service types" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Plumbing" }));
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    await userEvent.click(await screen.findByRole("button", { name: "Create account to submit" }));
    expect(await screen.findByText("Choose at least one service type.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Service types" })).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(screen.getByLabelText(/What needs attention/)).toHaveValue(
      "The kitchen tap leaks whenever it is turned off.",
    );
  });

  it("previews images/videos and revokes the image URL when removed", async () => {
    const user = userEvent.setup();
    openPage();
    await user.upload(screen.getByLabelText(/Photos & videos/), [
      file("tap.jpg", "image/jpeg"),
      file("leak.mp4", "video/mp4"),
    ]);
    const image = screen.getByAltText("Attachment: tap.jpg");
    const url = image.getAttribute("src");
    expect(screen.getByLabelText("Video attachment: leak.mp4")).toHaveAttribute("controls");
    await user.click(screen.getByRole("button", { name: "Remove tap.jpg" }));
    expect(screen.queryByAltText("Attachment: tap.jpg")).not.toBeInTheDocument();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(url);
    expect(screen.getByText("1 of 6 files attached")).toBeInTheDocument();
  });

  it("requires a selected property pin even after the street address is complete", async () => {
    const user = userEvent.setup();
    openPage();
    completeRequiredFields();
    await user.click(await screen.findByRole("button", { name: "Create account to submit" }));
    expect(screen.getByText(/Select the property location on the map/)).toHaveAttribute(
      "role",
      "alert",
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Tell us what needs fixing.",
    );
  });

  it("shows unsupported-file errors without adding the file", async () => {
    const user = userEvent.setup({ applyAccept: false });
    openPage();
    await user.upload(
      screen.getByLabelText(/Photos & videos/),
      file("document.pdf", "application/pdf"),
    );
    expect(screen.getByRole("alert")).toHaveTextContent("document.pdf");
    expect(screen.getByText("0 of 6 files attached")).toBeInTheDocument();
  });

  it("requires a customer account, preserves the draft/media, and never posts a ticket", async () => {
    const fetch = vi.fn().mockImplementation(async () => guestResponse());
    stubFetch(fetch);
    const user = userEvent.setup();
    openPage();
    completeRequiredFields();
    selectPropertyLocation();
    await user.upload(screen.getByLabelText(/Photos & videos/), file("tap.jpg", "image/jpeg"));
    await user.click(await screen.findByRole("button", { name: "Create account to submit" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Create your account.");
    expect(screen.getByText("Customer account", { exact: true })).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: /Technician/ })).not.toBeInTheDocument();
    await user.click(within(screen.getByRole("main")).getByRole("link", { name: "Log in" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Welcome back.");
    await user.click(screen.getByRole("link", { name: "Back to your service request" }));
    expect(screen.getByRole("button", { name: "Service types" })).toHaveTextContent("Plumbing");
    expect(screen.getByLabelText(/What needs attention/)).toHaveValue(
      "The kitchen tap leaks whenever it is turned off.",
    );
    expect(screen.getByLabelText(/Street address/)).toHaveValue("123 Example Street");
    expect(screen.getByText("29.424100, -98.493600")).toBeInTheDocument();
    expect(screen.getByAltText("Attachment: tap.jpg")).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(
      fetch.mock.calls.every(
        ([path, options]) => path === "/api/v1/auth/me" && options.method === "GET",
      ),
    ).toBe(true);
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it("retains public customer/technician choices outside the request flow", () => {
    openPage("/register");
    expect(screen.getAllByRole("radio")).toHaveLength(2);
    expect(screen.getByRole("radio", { name: /Technician/ })).toBeInTheDocument();
  });

  it("does not accept arbitrary auth return URLs", () => {
    expect(
      isServiceRequestAuthFlow(
        new URLSearchParams("intent=service-request&redirect=https://example.com"),
      ),
    ).toBe(false);
    expect(
      isServiceRequestAuthFlow(
        new URLSearchParams("intent=service-request&redirect=%2Frequest-service"),
      ),
    ).toBe(true);
  });
});
