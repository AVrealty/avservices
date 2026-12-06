import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ServiceNotificationForm } from "../src/components/work/ServiceNotificationForm";
import { mount, response } from "./work.helpers";

describe("service notification forms", () => {
  it("submits a public staff update and shows saved feedback", async () => {
    const fetcher = vi.fn().mockResolvedValue(
      response({
        work: { viewerId: "viewer" },
        request: {},
        message: "Your changes have been saved.",
      }),
    );
    vi.stubGlobal("fetch", fetcher);
    const updated = vi.fn();
    mount(
      "staff",
      <ServiceNotificationForm requestId="request-1" version={4} onUpdated={updated} />,
    );
    fireEvent.click(screen.getByText("Email a service update to the customer"));
    fireEvent.change(screen.getByLabelText("Message to customer"), {
      target: { value: "The replacement part arrives Friday." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send customer update" }));
    await waitFor(() => expect(updated).toHaveBeenCalledOnce());
    const body = JSON.parse(fetcher.mock.calls[0][1].body);
    expect(body).toMatchObject({
      action: "service_update",
      message: "The replacement part arrives Friday.",
      expectedRequestVersion: 4,
    });
    expect(body.operationKey).toBeTruthy();
    expect(await screen.findByText("Your changes have been saved.")).toBeInTheDocument();
  });

  it("reports a cash handover without calling the cash-confirmation endpoint", async () => {
    const fetcher = vi.fn().mockResolvedValue(
      response({
        work: { viewerId: "viewer" },
        request: {},
        message: "Your changes have been saved.",
      }),
    );
    vi.stubGlobal("fetch", fetcher);
    mount(
      "customer",
      <ServiceNotificationForm requestId="request-1" version={4} cash onUpdated={vi.fn()} />,
    );
    fireEvent.click(screen.getByText("Report cash handed over"));
    fireEvent.change(screen.getByLabelText("Who received the cash?"), {
      target: { value: "Alex" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Notify staff of cash payment" }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    expect(fetcher.mock.calls[0][0]).toContain("/service-work/requests/request-1/actions");
    expect(JSON.parse(fetcher.mock.calls[0][1].body)).toMatchObject({
      action: "cash_report",
      receivedBy: "Alex",
    });
    expect(screen.getByText(/Staff must verify receipt/)).toBeInTheDocument();
  });
});
