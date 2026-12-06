import {
  DAY_MS,
  type SeriesPoint,
  SMOOTHING_DAYS,
  type SmoothingDays,
  trailingMean,
} from "@workout-logger/core";
import type { TimePoint } from "../../components/chart/index.tsx";
import { i18n } from "../../i18n/index.ts";

/** Daily weigh-ins wander by more than a week's change; other metrics are sparse. */
export function defaultSmoothing(metric: {
  builtinKey: string | null;
}): SmoothingDays {
  return metric.builtinKey === "body_weight" ? 7 : 0;
}

const VALUES = SMOOTHING_DAYS.map(String);

export function smoothingOptions() {
  return SMOOTHING_DAYS.map((days) => ({
    value: String(days),
    label:
      days === 0
        ? i18n.t("body.smoothing.off")
        : i18n.t("body.smoothing.days", { count: days }),
  }));
}

export function parseSmoothing(value: string): SmoothingDays {
  return SMOOTHING_DAYS[VALUES.indexOf(value)] ?? 0;
}

/**
 * The trailing mean of `points` from `from` on, or undefined when smoothing
 * is off. The mean is taken before the cut, so the first shown value still
 * averages the days before the period.
 */
export function smoothedFrom(
  points: readonly SeriesPoint[],
  days: SmoothingDays,
  from: number | null,
): TimePoint[] | undefined {
  if (days === 0) return undefined;
  return trailingMean(points, days * DAY_MS)
    .filter((p) => from === null || p.at >= from)
    .map((p) => ({ t: p.at, v: p.value }));
}
