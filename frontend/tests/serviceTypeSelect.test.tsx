import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ServiceTypeSelect } from "../src/components/customer/ServiceTypeSelect";

const categories = [
  { id: "plumbing", name: "Plumbing" },
  { id: "electrical", name: "Electrical" },
];
function Picker({ disabled = false }: { disabled?: boolean }) {
  const [value, setValue] = useState<string[]>([]);
  return (
    <ServiceTypeSelect
      value={value}
      onChange={setValue}
      categories={categories}
      disabled={disabled}
    />
  );
}
describe("service type dropdown", () => {
  it("keeps multiple selections, closes with Escape and supports keyboard checkbox selection", async () => {
    const user = userEvent.setup();
    render(<Picker />);
    const trigger = screen.getByRole("button", { name: "Service types" });
    await user.click(trigger);
    await user.tab();
    expect(screen.getByRole("checkbox", { name: "Plumbing" })).toHaveFocus();
    await user.keyboard(" ");
    await user.tab();
    await user.keyboard(" ");
    expect(screen.getByRole("checkbox", { name: "Electrical" })).toBeChecked();
    await user.keyboard("{Escape}");
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveAccessibleDescription("Plumbing, Electrical");
    await user.click(trigger);
    expect(screen.getByRole("checkbox", { name: "Plumbing" })).toBeChecked();
    await user.click(screen.getByRole("checkbox", { name: "Plumbing" }));
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(trigger).toHaveTextContent("Electrical");
    expect(trigger).not.toHaveTextContent("Plumbing");
  });
  it("closes on outside click and respects disabled state", async () => {
    const view = render(<Picker />);
    await userEvent.click(screen.getByRole("button", { name: "Service types" }));
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    view.rerender(<Picker disabled />);
    expect(screen.getByRole("button", { name: "Service types" })).toBeDisabled();
  });
});
