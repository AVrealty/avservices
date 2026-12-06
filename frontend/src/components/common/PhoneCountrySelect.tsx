import { useEffect, useId, useRef, useState } from "react";
import type { CountryCode } from "libphonenumber-js/max";
import { phoneCountries, phoneCountry } from "@/content/phoneCountries";
import { Icon } from "./Icon";

export function PhoneCountrySelect({
  value,
  onChange,
  disabled = false,
}: {
  value: CountryCode;
  onChange: (value: CountryCode) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const selected = phoneCountry(value);
  const search = query.trim().toLowerCase();
  const options = phoneCountries.filter((item) =>
    `${item.name} ${item.country} +${item.callingCode}`.toLowerCase().includes(search),
  );
  const activeCountry = options[active];
  useEffect(() => {
    if (!open) return;
    searchInput.current?.focus();
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  useEffect(() => {
    if (open && activeCountry)
      document
        .getElementById(`${id}-${activeCountry.country}`)
        ?.scrollIntoView({ block: "nearest" });
  }, [open, activeCountry, id]);
  function show() {
    setQuery("");
    setActive(phoneCountries.findIndex((item) => item.country === value));
    setOpen(true);
  }
  function close() {
    setOpen(false);
    trigger.current?.focus();
  }
  function choose(country: CountryCode) {
    onChange(country);
    close();
  }
  return (
    <div
      ref={root}
      className="relative h-full shrink-0"
      onBlurCapture={(event) => {
        if (
          !(event.relatedTarget instanceof Node) ||
          !event.currentTarget.contains(event.relatedTarget)
        )
          setOpen(false);
      }}
    >
      <button
        ref={trigger}
        type="button"
        disabled={disabled}
        aria-label={`Phone country: ${selected.name} (+${selected.callingCode})`}
        aria-haspopup="dialog"
        aria-expanded={open && !disabled}
        aria-controls={open && !disabled ? `${id}-picker` : undefined}
        onClick={() => (open ? close() : show())}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            show();
          }
        }}
        className="flex h-full items-center gap-2 rounded-l-[7px] border-r border-slate-300 bg-transparent px-3 text-sm text-navy focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60"
      >
        <img
          src={selected.flag}
          alt=""
          width={24}
          height={16}
          className="h-4 w-6 shrink-0 rounded-[2px] object-cover"
        />
        <span>+{selected.callingCode}</span>
        <Icon name="chevron" className="size-3 rotate-90" />
      </button>
      {open && !disabled && (
        <div
          id={`${id}-picker`}
          role="dialog"
          aria-label="Choose phone country"
          className="absolute top-full left-0 z-50 mt-2 w-[min(22rem,calc(100vw_-_4rem))] rounded-lg border border-line bg-white p-2 shadow-xl"
        >
          <input
            ref={searchInput}
            type="search"
            role="combobox"
            aria-label="Search countries"
            aria-expanded="true"
            aria-autocomplete="list"
            aria-controls={`${id}-options`}
            aria-activedescendant={activeCountry ? `${id}-${activeCountry.country}` : undefined}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            placeholder="Search country or code"
            autoComplete="off"
            onKeyDown={(event) => {
              if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
                event.preventDefault();
                if (event.key === "Home") setActive(0);
                else if (event.key === "End") setActive(Math.max(0, options.length - 1));
                else
                  setActive((index) =>
                    Math.max(
                      0,
                      Math.min(options.length - 1, index + (event.key === "ArrowDown" ? 1 : -1)),
                    ),
                  );
              } else if (event.key === "Enter") {
                event.preventDefault();
                if (activeCountry) choose(activeCountry.country);
              } else if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                close();
              }
            }}
            className="h-11 w-full rounded border border-slate-300 px-3 text-sm"
          />
          <ul
            id={`${id}-options`}
            role="listbox"
            aria-label="Countries"
            className="mt-2 max-h-60 overflow-y-auto overscroll-contain"
          >
            {options.map((item, index) => (
              <li
                key={item.country}
                id={`${id}-${item.country}`}
                role="option"
                aria-label={`${item.name} +${item.callingCode}`}
                aria-selected={item.country === value}
                onPointerMove={() => setActive(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(item.country)}
                className={`flex cursor-pointer items-center gap-3 rounded px-3 py-2.5 text-sm ${active === index ? "bg-slate-100 text-navy" : "text-muted"}`}
              >
                <img
                  src={item.flag}
                  alt=""
                  width={24}
                  height={16}
                  loading="lazy"
                  className="h-4 w-6 shrink-0 rounded-[2px] object-cover"
                />
                <span className="min-w-0 flex-1">{item.name}</span>
                <span className="shrink-0">+{item.callingCode}</span>
              </li>
            ))}
          </ul>
          {!options.length && (
            <p role="status" className="p-3 text-sm">
              No countries found.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
