import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import App from "../src/App";
import { services } from "../src/content/site";
import type { RequestSubmission, SavedRequest } from "../src/types/requests";

const id = "11111111-1111-4111-8111-111111111111";
const saved: SavedRequest = {
  id,
  reference: "AV-000123",
  status: "submitted",
  priority: "high",
  version: 1,
  city: "San Antonio",
  createdAt: "2026-11-03T10:00:00Z",
  updatedAt: "2026-11-03T10:00:00Z",
  description: "Fridge is not cooling. Install panel. Use side entrance.",
  streetAddress: "123 Example St",
  stateCode: "TX",
  countryCode: "US",
  postalCode: "78253",
  location: { latitude: 29.42, longitude: -98.49, accuracyMeters: null },
  preferredTiming: null,
  items: [
    {
      id: "item-1",
      categoryId: "appliances",
      categoryName: "Appliance Repair",
    },
    {
      id: "item-2",
      categoryId: "electrical",
      categoryName: "Electrical",
    },
  ],
  attachments: [
    {
      id: "file-1",
      requestItemId: "item-1",
      filename: "fridge.png",
      kind: "image",
      mimeType: "image/png",
      sizeBytes: 10,
      contentUrl: `/api/v1/requests/${id}/attachments/file-1/content`,
    },
  ],
  events: [
    {
      id: "event-1",
      type: "submitted",
      status: "submitted",
      priority: "high",
      createdAt: "2026-11-03T10:00:00Z",
    },
  ],
};
function response(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}
function mockApi(
  role = "customer",
  handler?: (path: string, options: RequestInit) => Promise<Response> | undefined,
) {
  const user = {
    id: "viewer",
    fullName: "Bidur Siwakoti",
    email: "bidur@example.test",
    role,
    phone: null,
    avatarUrl: null,
    emailVerified: true,
  };
  const fetch = vi.fn(async (path: string, options: RequestInit) => {
    const override = handler?.(path, options);
    if (override) return override;
    if (path === "/api/v1/services")
      return response({ services: services.map(({ id, name }) => ({ id, name })) });
    if (path.endsWith("/request-summary"))
      return response({ total: 12, submitted: 8, underReview: 4, highPriority: 2 });
    if (path.includes("/requests?") || path.endsWith("/requests"))
      return response({ requests: [], nextCursor: null });
    if (path.endsWith(`/requests/${id}/overview`))
      return response({
        ...saved,
        viewerId: "viewer",
        services: saved.items.map((item) => ({
          id: item.id,
          name: item.categoryName,
          inspectionRequired: true,
          inspectionComplete: false,
          assigned: false,
          workStarted: false,
          partsReady: true,
          completionStatus: null,
          customerDecision: null,
          customerNote: null,
          canStart: false,
          canReport: false,
        })),
        assignments: [],
        currentEstimate: null,
        nextVisit: null,
        completions: [],
      });
    if (path.includes(`/requests/${id}/sections/details`))
      return response({
        description: saved.description,
        streetAddress: saved.streetAddress,
        city: saved.city,
        stateCode: saved.stateCode,
        postalCode: saved.postalCode,
        preferredTiming: saved.preferredTiming,
        latitude: saved.location.latitude,
        longitude: saved.location.longitude,
      });
    if (path.includes(`/requests/${id}/sections/attachments`))
      return response({ attachments: saved.attachments });
    if (path.endsWith(`/requests/${id}`)) return response({ request: saved });
    return response({ user, csrfToken: "request-csrf", dashboardPath: `/${role}/dashboard` });
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}
function open(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}
async function completeForm() {
  await screen.findByRole("button", { name: "Submit request" });
  fireEvent.click(screen.getByRole("button", { name: "Service types" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Appliance Repair" }));
  fireEvent.click(screen.getByRole("button", { name: "Done" }));
  fireEvent.change(screen.getByLabelText(/What needs attention/), {
    target: { value: "Fridge is not cooling" },
  });
  fireEvent.change(screen.getByLabelText(/Street address/), {
    target: { value: "123 Example St" },
  });
  fireEvent.change(screen.getByLabelText(/^City/), { target: { value: "San Antonio" } });
  fireEvent.change(screen.getByLabelText(/ZIP code/), { target: { value: "78253" } });
  fireEvent.click(screen.getByText("Enter coordinates manually"));
  fireEvent.change(screen.getByLabelText("Latitude"), { target: { value: "29.42" } });
  fireEvent.change(screen.getByLabelText("Longitude"), { target: { value: "-98.49" } });
  fireEvent.click(screen.getByRole("button", { name: "Set location" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Submit request" })).toBeEnabled());
}
describe("live service request flow", () => {
  it("selects and deselects service types without losing the common description or attachments", async () => {
    mockApi();
    open("/request-service");
    await completeForm();
    await userEvent.upload(screen.getByLabelText(/Photos & videos/), [
      new File(["panel"], "panel.png", { type: "image/png" }),
      new File(["property"], "property.png", { type: "image/png" }),
    ]);
    await userEvent.click(screen.getByRole("button", { name: "Service types" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Electrical" }));
    expect(screen.getByRole("checkbox", { name: "Appliance Repair" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Electrical" })).toBeChecked();
    await userEvent.click(screen.getByRole("checkbox", { name: "Electrical" }));
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.getByAltText("Attachment: panel.png")).toBeInTheDocument();
    expect(screen.getByAltText("Attachment: property.png")).toBeInTheDocument();
    expect(screen.getAllByLabelText(/What needs attention/)).toHaveLength(1);
    expect(screen.getByLabelText(/What needs attention/)).toHaveValue("Fridge is not cooling");
    expect(screen.queryByRole("button", { name: "Add another service" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Shared notes/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/applies to/)).not.toBeInTheDocument();
  });
  it("submits selected service types with one common description and opens the saved detail", async () => {
    const fetch = mockApi("customer", (path, options) =>
      path === "/api/v1/requests" && options.method === "POST"
        ? Promise.resolve(response({ request: { id, reference: saved.reference } }, 201))
        : undefined,
    );
    open("/request-service");
    await completeForm();
    await userEvent.click(screen.getByRole("button", { name: "Service types" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Electrical" }));
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    fireEvent.change(screen.getByLabelText("Priority"), { target: { value: "high" } });
    fireEvent.change(screen.getByLabelText(/What needs attention/), {
      target: { value: saved.description },
    });
    await userEvent.click(screen.getByRole("button", { name: "Submit request" }));
    expect(
      await screen.findByText("Request AV-000123 submitted successfully."),
    ).toBeInTheDocument();
    expect(screen.queryByText(saved.description)).not.toBeInTheDocument();
    const types = screen.getByRole("region", { name: "Current service progress" });
    expect(within(types).getByText("Appliance Repair")).toBeInTheDocument();
    expect(within(types).getByText("Electrical")).toBeInTheDocument();
    await userEvent.click(screen.getByText("Original request").closest("summary")!);
    expect(await screen.findByText(saved.description)).toBeInTheDocument();
    expect(screen.getByText("No preference")).toBeInTheDocument();
    expect(screen.queryByAltText("fridge.png")).not.toBeInTheDocument();
    await userEvent.click(screen.getByText("Your uploaded photos and videos").closest("summary")!);
    expect(await screen.findByAltText("fridge.png")).toHaveAttribute(
      "src",
      saved.attachments[0].contentUrl,
    );
    const submissions = fetch.mock.calls.filter(
      ([path, options]) => path === "/api/v1/requests" && options.method === "POST",
    );
    expect(submissions).toHaveLength(1);
    const body = JSON.parse(String(submissions[0][1].body)) as RequestSubmission;
    expect(body).toMatchObject({
      priority: "high",
      description: saved.description,
      categoryIds: ["appliances", "electrical"],
    });
    expect(body).not.toHaveProperty("items");
    expect(body).not.toHaveProperty("notes");
    expect(body.submissionKey).toMatch(/^[a-f0-9-]{36}$/);
    expect(submissions[0][1].headers).toHaveProperty("X-CSRF-Token", "request-csrf");
    expect(body).not.toHaveProperty("customerId");
  });
  it("retries an uncertain submission with exactly the original body and prevents editing until confirmed", async () => {
    let attempts = 0;
    const fetch = mockApi("customer", (path, options) =>
      path === "/api/v1/requests" && options.method === "POST"
        ? ++attempts === 1
          ? Promise.reject(new TypeError("Connection lost after commit"))
          : Promise.resolve(
              response({ request: { id, reference: saved.reference }, replayed: true }),
            )
        : undefined,
    );
    open("/request-service");
    await completeForm();
    await userEvent.click(screen.getByRole("button", { name: "Submit request" }));
    const retry = await screen.findByRole("button", { name: "Retry submission" });
    expect(screen.getByLabelText(/Street address/)).toBeDisabled();
    await userEvent.click(retry);
    expect(
      await screen.findByText("Request AV-000123 submitted successfully."),
    ).toBeInTheDocument();
    const bodies = fetch.mock.calls
      .filter(([path, options]) => path === "/api/v1/requests" && options.method === "POST")
      .map(([, options]) => options.body);
    expect(bodies).toHaveLength(2);
    expect(bodies[0]).toBe(bodies[1]);
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });
  it.each(["staff", "admin"])(
    "shows %s the submitted tasks and contact with the correct review privileges",
    async (role) => {
      const fetch = mockApi(role, (path) => {
        if (path.endsWith(`/requests/${id}`))
          return Promise.resolve(
            response({
              request: {
                ...saved,
                customer: {
                  fullName: "Home Owner",
                  email: "home@example.test",
                  phone: "+15125550123",
                },
              },
            }),
          );
        if (path.endsWith("/start-review"))
          return Promise.resolve(
            response({
              request: { ...saved, status: "under_review", priority: "normal", version: 2 },
              message: "The request is now under review.",
            }),
          );
        return undefined;
      });
      open(`/${role}/requests/${id}`);
      expect(await screen.findByText("Home Owner")).toBeInTheDocument();
      expect(screen.getByText(saved.description)).toBeInTheDocument();
      if (role === "admin") {
        expect(screen.queryByRole("button", { name: "Start review" })).not.toBeInTheDocument();
        expect(fetch.mock.calls.every(([, options]) => options.method === "GET")).toBe(true);
      } else {
        fireEvent.change(screen.getByLabelText("Priority"), { target: { value: "normal" } });
        await userEvent.click(screen.getByRole("button", { name: "Start review" }));
        expect(await screen.findByText("The request is now under review.")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Start review" })).not.toBeInTheDocument();
        const call = fetch.mock.calls.find(([path]) => path.endsWith("/start-review"))!;
        expect(JSON.parse(String(call[1].body))).toEqual({
          expectedVersion: 1,
          priority: "normal",
        });
        expect(call[1].headers).toHaveProperty("X-CSRF-Token", "request-csrf");
      }
    },
  );
  it("loads real overview counts and filters the queue from a card", async () => {
    const fetch = mockApi("staff");
    open("/staff/dashboard");
    const overview = await screen.findByLabelText("Request overview");
    const high = within(overview).getByRole("link", { name: /High priority/ });
    await waitFor(() => expect(high).toHaveTextContent("2"));
    await userEvent.click(high);
    expect(await screen.findByLabelText("Filter priority")).toHaveValue("high");
    expect(await screen.findByText("No requests found")).toBeInTheDocument();
    expect(fetch.mock.calls.some(([path]) => path === "/api/v1/staff/requests?priority=high")).toBe(
      true,
    );
    expect(screen.queryByText("Avery Brooks")).not.toBeInTheDocument();
  });
});
