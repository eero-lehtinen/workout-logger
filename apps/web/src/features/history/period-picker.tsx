import { useTranslation } from "react-i18next";
import {
  ResponsiveSegmented,
  type SegmentedMinWidth,
} from "../../components/segmented.tsx";
import { type Period, type PeriodValue, periodOptions } from "./period.ts";

/**
 * What else shares this `@container` row with the period picker. Each slot
 * names the container width where the segmented buttons fit cleanly beside it,
 * with and without the extra "Reset" option.
 */
const WIDTHS: Record<
  "alone" | "heading" | "switch" | "toolbar" | "fullScreen",
  readonly [normal: SegmentedMinWidth, withReset: SegmentedMinWidth]
> = {
  alone: ["14rem", "18rem"],
  heading: ["21rem", "25rem"],
  switch: ["27rem", "31rem"],
  toolbar: ["31rem", "34rem"],
  fullScreen: ["44rem", "52rem"],
};

export type PeriodRow = keyof typeof WIDTHS;

/**
 * The history period control shared by every history screen: segmented buttons
 * whenever they fit in the enclosing `@container` row, and a compact dropdown
 * only when the row is too narrow.
 */
export function PeriodPicker(props: {
  period: Period;
  onChange: (value: PeriodValue) => void;
  row?: PeriodRow;
  className?: string | undefined;
}) {
  const { t } = useTranslation();
  const [normal, withReset] = WIDTHS[props.row ?? "alone"];
  return (
    <ResponsiveSegmented
      label={t("history.periods.label")}
      value={props.period.value}
      onChange={props.onChange}
      options={periodOptions(props.period.since)}
      minWidth={props.period.since ? withReset : normal}
      className={props.className}
    />
  );
}
