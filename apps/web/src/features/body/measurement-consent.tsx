import { Link } from "@tanstack/react-router";
import { Trans } from "react-i18next";

/**
 * The checkbox a session asks with when `useMeasurementConsent` says it
 * must. Whatever stores measurements stays disabled until it is checked.
 */
export function MeasurementConsent(props: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-start gap-2 text-sm">
      <input
        type="checkbox"
        checked={props.checked}
        onChange={(event) => props.onChange(event.target.checked)}
        className="mt-0.5 size-4 shrink-0 accent-ink"
      />
      <span>
        <Trans
          i18nKey="body.consent"
          components={{
            privacy: <Link to="/privacy" className="underline" />,
          }}
        />
      </span>
    </label>
  );
}
