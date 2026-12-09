import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup } from "@base-ui/react/toggle-group";
import { clsx } from "clsx";
import { Select } from "./select.tsx";

type Choice<T extends string> =
  | { deselectable?: false; value: T; onChange: (value: T) => void }
  /** Pressing the chosen option again clears it. */
  | {
      deselectable: true;
      value: T | null;
      onChange: (value: T | null) => void;
    };

/** Pick one of a few options. */
export function Segmented<T extends string>(
  props: Choice<T> & {
    label: string;
    options: readonly { value: T; label: string }[];
    size?: "sm" | "md";
    className?: string | undefined;
  },
) {
  return (
    <ToggleGroup
      aria-label={props.label}
      value={props.value === null ? [] : [props.value]}
      onValueChange={(values) => {
        const next = values[0] as T | undefined;
        if (next !== undefined) props.onChange(next);
        else if (props.deselectable) props.onChange(null);
      }}
      // The track's 4px padding keeps the thumb's corners concentric with it
      // (12px outside, 8px inside).
      className={clsx(
        "inline-flex shrink-0 rounded-xl bg-surface p-1",
        props.className,
      )}
    >
      {props.options.map((option) => (
        <Toggle
          key={option.value}
          value={option.value}
          className={clsx(
            "rounded-lg font-medium whitespace-nowrap text-ink-muted transition-colors data-pressed:bg-selected data-pressed:text-ink data-pressed:shadow-sm",
            props.size === "sm"
              ? "h-7 min-w-9 px-2.5 text-sm"
              : "h-8 min-w-14 px-3 text-[0.9375rem]",
          )}
        >
          {option.label}
        </Toggle>
      ))}
    </ToggleGroup>
  );
}

/**
 * Container widths where a segmented control fits alongside its siblings.
 * Literal class strings so Tailwind v4 includes every variant.
 */
const SHOW_SEGMENTED = {
  "14rem": "hidden @[14rem]:inline-flex",
  "18rem": "hidden @[18rem]:inline-flex",
  "21rem": "hidden @[21rem]:inline-flex",
  "25rem": "hidden @[25rem]:inline-flex",
  "27rem": "hidden @[27rem]:inline-flex",
  "31rem": "hidden @[31rem]:inline-flex",
  "34rem": "hidden @[34rem]:inline-flex",
  "44rem": "hidden @[44rem]:inline-flex",
  "52rem": "hidden @[52rem]:inline-flex",
} as const;

const SHOW_SELECT = {
  "14rem": "inline-flex @[14rem]:hidden",
  "18rem": "inline-flex @[18rem]:hidden",
  "21rem": "inline-flex @[21rem]:hidden",
  "25rem": "inline-flex @[25rem]:hidden",
  "27rem": "inline-flex @[27rem]:hidden",
  "31rem": "inline-flex @[31rem]:hidden",
  "34rem": "inline-flex @[34rem]:hidden",
  "44rem": "inline-flex @[44rem]:hidden",
  "52rem": "inline-flex @[52rem]:hidden",
} as const;

export type SegmentedMinWidth = keyof typeof SHOW_SEGMENTED;

/**
 * Renders as a `Segmented` control when the enclosing `@container` is at least
 * `minWidth`, and collapses to a compact `Select` otherwise.
 */
export function ResponsiveSegmented<T extends string>(props: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: readonly { value: T; label: string }[];
  minWidth: SegmentedMinWidth;
  shrink?: boolean;
  className?: string | undefined;
}) {
  return (
    <>
      <span className={clsx(SHOW_SEGMENTED[props.minWidth], props.className)}>
        <Segmented
          label={props.label}
          size="sm"
          value={props.value}
          onChange={props.onChange}
          options={props.options}
        />
      </span>
      <span
        className={clsx(
          SHOW_SELECT[props.minWidth],
          props.shrink && "min-w-0 shrink",
          props.className,
        )}
      >
        <Select
          label={props.label}
          size="sm"
          shrink={Boolean(props.shrink)}
          value={props.value}
          onChange={props.onChange}
          options={props.options}
        />
      </span>
    </>
  );
}
