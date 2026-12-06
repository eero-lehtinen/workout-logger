import { clsx } from "clsx";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { parseDecimal } from "./values.ts";

export const inputClass =
  "h-11 w-full min-w-0 rounded-xl bg-chalk px-3 font-semibold outline-none ring-1 ring-rule placeholder:font-normal placeholder:text-ink-muted focus:ring-2 focus:ring-ink aria-invalid:ring-2 aria-invalid:ring-danger";

/** Whether `text` is empty or a number, with a decimal comma or point. */
export function isNumberOrEmpty(text: string): boolean {
  return text.trim() === "" || parseDecimal(text) !== null;
}

/** A decimal number typed as text, so a comma works on every keyboard. */
export function NumberField(props: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string | undefined;
  /** Shown inside the field's start, e.g. the side. */
  prefix?: ReactNode;
  autoFocus?: boolean;
}) {
  const { t } = useTranslation();
  const invalid = !isNumberOrEmpty(props.value);
  return (
    <label className="relative block min-w-0 flex-1">
      {props.prefix && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm font-medium text-ink-muted"
        >
          {props.prefix}
        </span>
      )}
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        enterKeyHint="done"
        aria-label={props.label}
        aria-invalid={invalid || undefined}
        title={invalid ? t("body.logSheet.invalid") : undefined}
        value={props.value}
        placeholder={props.placeholder}
        // biome-ignore lint/a11y/noAutofocus: the field a sheet was opened to fill
        autoFocus={props.autoFocus}
        onChange={(e) => props.onChange(e.target.value)}
        className={clsx(inputClass, "tabular", props.prefix && "pl-8")}
      />
    </label>
  );
}

export function TextField(props: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  maxLength?: number;
}) {
  return (
    <input
      type="text"
      aria-label={props.label}
      value={props.value}
      placeholder={props.placeholder}
      maxLength={props.maxLength ?? 60}
      onChange={(e) => props.onChange(e.target.value)}
      className={inputClass}
    />
  );
}

/** Date and time in the device's zone, as a `datetime-local` value. */
export function DateTimeField(props: {
  label: string;
  value: string;
  max?: string;
  onChange: (value: string) => void;
}) {
  return (
    <input
      type="datetime-local"
      aria-label={props.label}
      value={props.value}
      max={props.max}
      onChange={(e) => props.onChange(e.target.value)}
      className={clsx(inputClass, "tabular")}
    />
  );
}
