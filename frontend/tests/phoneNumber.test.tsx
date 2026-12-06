import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PhoneNumberField } from "../src/components/common/PhoneNumberField";
import { phoneCountries } from "../src/content/phoneCountries";
import { internationalPhone, readPhoneDraft } from "../src/utils/phone";

function open(defaultValue?: string | null, disabled = false) {
  const submitted = vi.fn();
  const result = render(
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submitted(new FormData(event.currentTarget).get("phone"));
      }}
    >
      <PhoneNumberField defaultValue={defaultValue} disabled={disabled} />
      <button>Save</button>
    </form>,
  );
  return {
    ...result,
    submitted,
    number: screen.getByRole("textbox", { name: /Phone number/ }) as HTMLInputElement,
  };
}

describe("country and phone input", () => {
  it("defaults to US, formats as typed, submits one international number, and supports clearing", async () => {
    const h = open();
    expect(
      screen.getByRole("button", { name: "Phone country: United States (+1)" }),
    ).toBeInTheDocument();
    expect(h.number).toHaveAttribute("inputmode", "tel");
    await userEvent.type(h.number, "5125550123");
    expect(h.number).toHaveValue("(512) 555-0123");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(h.submitted).toHaveBeenLastCalledWith("+15125550123");
    await userEvent.clear(h.number);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(h.submitted).toHaveBeenLastCalledWith("");
  });
  it("searches countries by name and calling code and supports keyboard selection and escape", async () => {
    const h = open();
    const trigger = screen.getByRole("button", { name: /Phone country:/ });
    await userEvent.click(trigger);
    const search = screen.getByRole("combobox", { name: "Search countries" });
    expect(search).toHaveFocus();
    await userEvent.type(search, "nepal");
    expect(screen.getAllByRole("option")).toHaveLength(1);
    await userEvent.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: "Phone country: Nepal (+977)" })).toHaveFocus();
    await userEvent.type(h.number, "9841234567");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(h.submitted).toHaveBeenLastCalledWith("+9779841234567");
    await userEvent.click(trigger);
    await userEvent.type(screen.getByRole("combobox", { name: "Search countries" }), "+1");
    const options = screen.getAllByRole("option");
    expect(options.length).toBeGreaterThan(1);
    expect(options.some((option) => option.textContent?.includes("Canada"))).toBe(true);
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(h.submitted).toHaveBeenCalledTimes(1);
  });
  it("keeps shared calling codes as separate countries and preserves national digits when switching", async () => {
    const h = open("+15125550123");
    await userEvent.click(screen.getByRole("button", { name: /Phone country:/ }));
    await userEvent.type(screen.getByRole("combobox", { name: "Search countries" }), "canada");
    await userEvent.click(screen.getByRole("option", { name: "Canada +1" }));
    expect(screen.getByRole("button", { name: "Phone country: Canada (+1)" })).toBeInTheDocument();
    expect(h.number).toHaveValue("(512) 555-0123");
  });
  it.each([
    ["+442079460018", "United Kingdom", "44", "020 7946 0018"],
    ["+14165550123", "Canada", "1", "(416) 555-0123"],
  ])("loads saved %s with its country and national number", (value, country, code, national) => {
    const h = open(value);
    expect(h.number).toHaveValue(national);
    expect(
      screen.getByRole("button", { name: `Phone country: ${country} (+${code})` }),
    ).toBeInTheDocument();
  });
  it("accepts pasted international numbers and selects the detected country", async () => {
    const h = open();
    await userEvent.click(h.number);
    await userEvent.paste("+44 20 7946 0018");
    expect(h.number).toHaveValue("020 7946 0018");
    expect(
      screen.getByRole("button", { name: "Phone country: United Kingdom (+44)" }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(h.submitted).toHaveBeenLastCalledWith("+442079460018");
  });
  it("blocks invalid numbers with useful feedback and recovers after correction", async () => {
    const h = open();
    await userEvent.type(h.number, "123");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter a valid phone number.");
    expect(h.submitted).not.toHaveBeenCalled();
    await userEvent.clear(h.number);
    await userEvent.type(h.number, "5125550123");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(h.submitted).toHaveBeenLastCalledWith("+15125550123");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
  it("allows deleting through inserted formatting and editing in the middle", async () => {
    const h = open("+15125550123");
    await userEvent.click(h.number);
    h.number.setSelectionRange(6, 6);
    await userEvent.keyboard("{Backspace}");
    expect(String((h.number as HTMLInputElement).value).replace(/\D/g, "")).toBe("515550123");
    fireEvent.change(h.number, { target: { value: "5125550123" } });
    h.number.setSelectionRange(8, 8);
    await userEvent.keyboard("9");
    expect(String((h.number as HTMLInputElement).value).replace(/\D/g, "")).toBe("51255950123");
  });
  it("closes outside, handles empty searches, and includes local flags for every country", async () => {
    const h = open();
    expect(phoneCountries).toHaveLength(245);
    expect(
      phoneCountries.every(
        (country) => Boolean(country.flag) && !country.flag.startsWith("https:"),
      ),
    ).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: /Phone country:/ }));
    await userEvent.type(
      screen.getByRole("combobox", { name: "Search countries" }),
      "no-such-country",
    );
    expect(screen.getByRole("status")).toHaveTextContent("No countries found.");
    await userEvent.keyboard("{Enter}");
    expect(h.submitted).not.toHaveBeenCalled();
    await userEvent.click(h.number);
    expect(screen.queryByRole("dialog", { name: "Choose phone country" })).not.toBeInTheDocument();
  });
  it("preserves older unrecognized saved values and disables preview controls", async () => {
    const h = open("old invalid value", true);
    expect(h.number).toHaveValue("old invalid value");
    expect(h.number).toBeDisabled();
    expect(screen.getByRole("button", { name: /Phone country:/ })).toBeDisabled();
    expect(readPhoneDraft(null)).toEqual({ country: "US", number: "" });
    expect(internationalPhone("Call +15125550123", "US")).toBeUndefined();
  });
});
