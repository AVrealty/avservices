import { useId, useLayoutEffect, useRef, useState } from "react";
import { PhoneCountrySelect } from "./PhoneCountrySelect";
import { formatPhoneDraft, internationalPhone, phoneError, readPhoneDraft } from "@/utils/phone";

export function PhoneNumberField({
  defaultValue,
  disabled = false,
  name = "phone",
  label = "Phone number",
}: {
  defaultValue?: string | null;
  disabled?: boolean;
  name?: string;
  label?: string;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const caretDigits = useRef<number | null>(null);
  const [draft, setDraft] = useState(() => readPhoneDraft(defaultValue));
  const [touched, setTouched] = useState(false);
  const normalized = internationalPhone(draft.number, draft.country);
  const error = draft.number.trim() && !normalized ? phoneError : "";
  useLayoutEffect(() => {
    input.current?.setCustomValidity(error);
    if (input.current && caretDigits.current !== null) {
      let digits = 0,
        position = 0;
      while (position < draft.number.length && digits < caretDigits.current) {
        if (/\d/.test(draft.number[position])) digits++;
        position++;
      }
      input.current.setSelectionRange(position, position);
      caretDigits.current = null;
    }
  }, [error, draft]);
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-2 block text-sm font-medium">
        {label} <span className="font-normal text-muted">(optional)</span>
      </label>
      <div className="flex h-12 min-w-0 rounded-lg border border-slate-300 bg-white focus-within:border-sky-700 focus-within:outline-2 focus-within:outline-offset-4 focus-within:outline-sky-700">
        <PhoneCountrySelect
          value={draft.country}
          disabled={disabled}
          onChange={(country) => {
            setDraft(formatPhoneDraft(draft.number, country));
          }}
        />
        <input
          ref={input}
          id={id}
          name={`${name}-national`}
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          maxLength={50}
          disabled={disabled}
          value={draft.number}
          placeholder={draft.country === "US" ? "(512) 555-0123" : "Phone number"}
          aria-invalid={touched && Boolean(error)}
          aria-describedby={touched && error ? `${id}-error` : undefined}
          onInvalid={() => setTouched(true)}
          onBlur={() => setTouched(true)}
          onChange={(event) => {
            let value = event.currentTarget.value;
            const caret = event.currentTarget.selectionStart ?? value.length;
            const inputType = (event.nativeEvent as InputEvent).inputType ?? "";
            if (
              inputType.startsWith("delete") &&
              value.replace(/\D/g, "") === draft.number.replace(/\D/g, "")
            ) {
              value =
                inputType === "deleteContentForward"
                  ? value.slice(0, caret) + value.slice(caret).replace(/\d/, "")
                  : value.slice(0, caret).replace(/\d(?=\D*$)/, "") + value.slice(caret);
            }
            const next = formatPhoneDraft(value, draft.country);
            caretDigits.current = value.trim().startsWith("+")
              ? null
              : value.slice(0, caret).replace(/\D/g, "").length;
            setDraft(next);
          }}
          className="h-full w-full min-w-0 flex-1 rounded-r-[7px] border-0 bg-transparent px-3 text-base text-navy focus-visible:outline-none disabled:opacity-60"
        />
      </div>
      <input
        type="hidden"
        name={name}
        value={normalized ?? draft.number.trim()}
        disabled={disabled}
      />
      {touched && error && (
        <p id={`${id}-error`} role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
