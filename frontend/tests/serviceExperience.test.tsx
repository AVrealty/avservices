import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { LiveWorkflowPanel } from "../src/components/work/LiveWorkflowPanel";
import { AssignmentActions } from "../src/components/staff/AssignmentActions";
import { mount, work, report, estimate, savedRequest, response } from "./work.helpers";
import type { ServiceWork, WorkServiceItem, CustomerCompletion } from "../src/types/work";
import type { Role } from "../src/services/auth";

const lawn: WorkServiceItem = {
  id: "item-1",
  name: "Lawn mowing",
  inspectionRequired: false,
  inspectionComplete: true,
  assigned: true,
  workStarted: false,
  partsReady: true,
  completionStatus: null,
  customerDecision: null,
  customerNote: null,
  canStart: true,
  canReport: false,
};
const fridge: WorkServiceItem = {
  ...lawn,
  id: "item-2",
  name: "Refrigerator repair",
  inspectionRequired: true,
  partsReady: false,
  canStart: false,
};
const completed: CustomerCompletion = {
  id: "completion-1",
  version: 2,
  revision: 1,
  actualDate: "2026-11-03",
  summary: "Mowed the lawn and repaired the refrigerator. Both services passed the final checks.",
  services: [lawn, fridge].map((service) => ({
    id: service.id,
    name: service.name,
    decision: null,
    note: null,
  })),
  attachments: [],
};
function state(extra: Partial<ServiceWork> = {}): ServiceWork {
  return {
    ...work,
    status: "awaiting_parts",
    services: [lawn, fridge],
    inspectionReady: true,
    currentEstimateId: estimate.id,
    estimates: [
      {
        ...estimate,
        status: "accepted",
        parts: [
          {
            id: "part-1",
            description: "Compressor",
            quantity: 1,
            requestItemId: fridge.id,
            ready: false,
          },
        ],
      },
    ],
    ...extra,
  };
}
function setup(role: Role, initial: ServiceWork, after = initial, failOnce = false) {
  let current = initial,
    attempts = 0;
  const fetch = vi.fn(async (path: string, options?: RequestInit) => {
    if (options?.method === "POST") {
      if (failOnce && ++attempts === 1)
        return response(
          { error: { code: "SERVICE_UNAVAILABLE", message: "Please retry your saved response." } },
          503,
        );
      current = after;
      return response({
        work: current,
        request: { ...savedRequest, version: after.version, status: after.status },
        message: "Your changes have been saved.",
        replayed: false,
      });
    }
    return response(
      path.includes("/messages")
        ? { viewerId: "viewer", messages: [], hasMore: false }
        : { work: current },
    );
  });
  vi.stubGlobal("fetch", fetch);
  mount(role, <LiveWorkflowPanel request={savedRequest} role={role} onUpdated={vi.fn()} />);
  return fetch;
}
const posts = (fetch: ReturnType<typeof setup>) =>
  fetch.mock.calls.filter(([, options]) => options?.method === "POST");
const body = (fetch: ReturnType<typeof setup>) => JSON.parse(String(posts(fetch)[0]?.[1]?.body));

describe("professional service planning", () => {
  it("lets staff plan a follow-up visit while assignment changes remain locked", async () => {
    mount(
      "staff",
      <AssignmentActions
        assignment={{
          id: "group",
          requestId: "request",
          reference: "AV-000123",
          city: "San Antonio",
          status: "active",
          version: 1,
          createdAt: savedRequest.createdAt,
          endedAt: null,
          technician: { fullName: "Alex", avatarUrl: null, eligible: true },
          services: [],
          appointments: [],
        }}
        disabled={false}
        canChangeAssignment={false}
        onReassign={vi.fn()}
        onEnd={vi.fn()}
        onSchedule={vi.fn()}
      />,
    );
    expect(screen.queryByRole("button", { name: "Reassign services" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "End assignment" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Plan visit" }));
    expect(screen.getByLabelText("Visit date")).toBeInTheDocument();
  });
  it("lets staff choose direct quoting independently for each selected service", async () => {
    const fetch = setup(
      "staff",
      state({
        status: "under_review",
        servicePlanEditable: true,
        inspectionReady: false,
        estimates: [],
        currentEstimateId: null,
        services: [{ ...lawn, inspectionRequired: true, canStart: false }, fridge],
      }),
    );
    const choice = await screen.findByLabelText("Inspection requirement for Lawn mowing");
    await userEvent.selectOptions(choice, "direct");
    await userEvent.click(screen.getByRole("button", { name: "Save service plan" }));
    await waitFor(() => expect(posts(fetch)).toHaveLength(1));
    expect(body(fetch)).toMatchObject({
      action: "service_plan",
      expectedRequestVersion: 2,
      services: [
        { id: lawn.id, inspectionRequired: false },
        { id: fridge.id, inspectionRequired: true },
      ],
    });
    expect(posts(fetch)[0][1]?.headers).toMatchObject({ "X-CSRF-Token": "work-csrf" });
  });
  it("offers an estimate before technician assignment when no inspection is needed", async () => {
    setup(
      "staff",
      state({
        status: "ready_for_estimate",
        services: [{ ...lawn, assigned: false, canStart: false }],
        assignments: [],
        estimates: [],
        currentEstimateId: null,
      }),
    );
    expect(await screen.findByRole("heading", { name: "Create estimate" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start selected work" })).not.toBeInTheDocument();
  });
  it("starts only ready services without waiting for another service's parts", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const fetch = setup(
      "staff",
      state(),
      state({
        status: "repair_in_progress",
        version: 3,
        services: [{ ...lawn, workStarted: true, canStart: false, canReport: true }, fridge],
      }),
    );
    const start = await screen.findByRole("button", { name: "Start selected work" });
    expect(start).toBeDisabled();
    expect(
      screen.queryByRole("checkbox", { name: "Start Refrigerator repair" }),
    ).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("checkbox", { name: "Start Lawn mowing" }));
    await userEvent.click(start);
    expect(await screen.findByText("Your changes have been saved.")).toBeInTheDocument();
    expect(body(fetch)).toMatchObject({
      action: "repair_start",
      requestItemIds: [lawn.id],
      id: estimate.id,
    });
  });
  it("lets the customer confirm individual parts while other work is in progress", async () => {
    const fetch = setup("customer", state({ status: "repair_in_progress" }));
    await userEvent.click(await screen.findByRole("checkbox", { name: /Compressor × 1/ }));
    await userEvent.click(screen.getByRole("button", { name: "Confirm parts ready" }));
    await waitFor(() => expect(posts(fetch)).toHaveLength(1));
    expect(body(fetch)).toMatchObject({
      action: "parts_ready",
      partIds: ["part-1"],
      confirmed: true,
    });
  });
  it("links parts to services and excludes read-only part metadata when saving an estimate", async () => {
    const draft = {
      ...estimate,
      status: "draft" as const,
      parts: [
        {
          id: "old-part",
          description: "Compressor",
          quantity: 1,
          ready: true,
          requestItemId: null,
        },
      ],
    };
    const fetch = setup(
      "staff",
      state({ status: "ready_for_estimate", estimates: [draft], currentEstimateId: null }),
    );
    await userEvent.selectOptions(await screen.findByLabelText("Service for part 1"), fridge.id);
    await userEvent.click(screen.getByRole("button", { name: "Save estimate draft" }));
    await waitFor(() => expect(posts(fetch)).toHaveLength(1));
    expect(body(fetch).parts).toEqual([
      { description: "Compressor", quantity: 1, requestItemId: fridge.id },
    ]);
  });
  it("does not ask the technician for a needless inspection on a direct-quoted lawn job", async () => {
    setup(
      "technician",
      state({
        status: "assigned",
        currentEstimateId: null,
        estimates: [],
        services: [{ ...lawn, canStart: false }],
        assignments: [{ ...work.assignments[0], services: [{ id: lawn.id, name: lawn.name }] }],
      }),
    );
    await screen.findByRole("region", { name: "Progress by service" });
    expect(
      screen.queryByRole("button", { name: "Submit inspection report" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Submit completion report" }),
    ).not.toBeInTheDocument();
  });
});

describe("customer acceptance before closure", () => {
  it("keeps staff closure unavailable after technical acceptance until the customer confirms", async () => {
    setup(
      "staff",
      state({
        status: "awaiting_customer_confirmation",
        completionReady: true,
        customerConfirmed: false,
        completions: [completed],
      }),
    );
    await screen.findByText(completed.summary);
    expect(screen.queryByRole("button", { name: "Close service request" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirm completion" })).not.toBeInTheDocument();
  });
  it("records customer acceptance for selected services without accepting the others", async () => {
    const after = state({
      status: "awaiting_customer_confirmation",
      version: 3,
      completionReady: true,
      customerConfirmed: false,
      completions: [
        {
          ...completed,
          services: [{ ...completed.services[0], decision: "confirmed" }, completed.services[1]],
        },
      ],
    });
    const fetch = setup(
      "customer",
      state({
        status: "awaiting_customer_confirmation",
        completionReady: true,
        completions: [completed],
      }),
      after,
    );
    const confirm = await screen.findByRole("button", { name: "Confirm completion" });
    expect(confirm).toBeDisabled();
    await userEvent.click(screen.getByRole("checkbox", { name: "Review Lawn mowing" }));
    await userEvent.click(confirm);
    expect(await screen.findByText("Completion confirmed")).toBeInTheDocument();
    expect(body(fetch)).toMatchObject({
      action: "completion_respond",
      id: completed.id,
      expectedVersion: 2,
      requestItemIds: [lawn.id],
      decision: "confirmed",
    });
    expect(
      screen.getByRole("checkbox", { name: "Review Refrigerator repair" }),
    ).toBeInTheDocument();
  });
  it("requires issue details and sends them with the affected service", async () => {
    const fetch = setup(
      "customer",
      state({ status: "awaiting_customer_confirmation", completions: [completed] }),
    );
    await userEvent.click(await screen.findByRole("checkbox", { name: "Review Lawn mowing" }));
    await userEvent.click(screen.getByRole("button", { name: "Report an issue" }));
    expect(posts(fetch)).toHaveLength(0);
    fireEvent.change(screen.getByLabelText("What needs attention?"), {
      target: { value: "The grass near the fence was missed." },
    });
    await userEvent.click(screen.getByRole("button", { name: "Report an issue" }));
    await waitFor(() => expect(posts(fetch)).toHaveLength(1));
    expect(body(fetch)).toMatchObject({
      decision: "issue_reported",
      note: "The grass near the fence was missed.",
      requestItemIds: [lawn.id],
    });
  });
  it("retries an uncertain completion response with the same content and operation key", async () => {
    const fetch = setup(
      "customer",
      state({ status: "awaiting_customer_confirmation", completions: [completed] }),
      state({ version: 3, status: "ready_to_close", customerConfirmed: true }),
      true,
    );
    await userEvent.click(await screen.findByRole("checkbox", { name: "Review Lawn mowing" }));
    await userEvent.click(screen.getByRole("button", { name: "Confirm completion" }));
    expect(await screen.findByRole("button", { name: "Retry saved action" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Review Lawn mowing" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Retry saved action" }));
    expect(await screen.findByText("Your changes have been saved.")).toBeInTheDocument();
    expect(posts(fetch)).toHaveLength(2);
    expect(posts(fetch)[0][1]?.body).toBe(posts(fetch)[1][1]?.body);
  });
  it("requires staff to write a public summary and explicitly choose which evidence to share", async () => {
    const evidence = {
      id: "photo-1",
      filename: "after.png",
      kind: "image" as const,
      mimeType: "image/png",
      sizeBytes: 100,
      contentUrl: "/private-photo",
    };
    const completion = {
      ...report,
      kind: "completion" as const,
      customerSummary: null,
      attachments: [evidence],
    };
    const fetch = setup("staff", state({ status: "completion_review", reports: [completion] }));
    const accept = await screen.findByRole("button", { name: "Accept report" });
    expect(accept).toBeDisabled();
    const share = screen.getByRole("checkbox", { name: "Share after.png with the customer" });
    expect(share).not.toBeChecked();
    fireEvent.change(screen.getByLabelText("Completion summary for the customer"), {
      target: { value: "The lawn was mowed and the cuttings removed." },
    });
    await userEvent.click(share);
    await userEvent.click(accept);
    await waitFor(() => expect(posts(fetch)).toHaveLength(1));
    expect(body(fetch)).toMatchObject({
      action: "report_review",
      customerSummary: "The lawn was mowed and the cuttings removed.",
      sharedAttachmentIds: [evidence.id],
    });
    expect(body(fetch)).not.toHaveProperty("findings");
  });
  it("never renders internal technician report text in the customer's completion screen", async () => {
    setup(
      "customer",
      state({
        reports: [{ ...report, findings: "Internal diagnostic note" }],
        completions: [completed],
      }),
    );
    await screen.findByText(completed.summary);
    expect(screen.queryByText("Internal diagnostic note")).not.toBeInTheDocument();
  });
  it("keeps administrative service views read-only", async () => {
    setup("admin", state({ servicePlanEditable: true, completions: [completed] }));
    await screen.findByText(completed.summary);
    for (const name of [
      "Save service plan",
      "Confirm completion",
      "Report an issue",
      "Start selected work",
      "Close service request",
    ])
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
  });
});
