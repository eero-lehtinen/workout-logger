import {
  type ChartViewItem,
  type DisplayUnits,
  type MetricItem,
  type MetricSeriesRef,
  metricDisplayUnit,
  type ResolvedSeries,
  type SeriesData,
  type SeriesRef,
  seriesKey,
  type ViewSeries,
} from "@workout-logger/core";
import type { MultiSeries } from "../../../components/chart/index.tsx";
import { seriesColor } from "../../../components/chart/theme.ts";
import { DAYS_PER_MONTH } from "../../../components/chart/trend.ts";
import { i18n } from "../../../i18n/index.ts";
import { numberFormat } from "../../../lib/format.ts";
import { readPreference } from "../../../lib/preference.ts";
import {
  formatMetric,
  formatTrendRate,
  metricLabel,
} from "../../history/metrics.ts";
import { smoothedFrom } from "../smoothing.ts";
import { formatChange, formatValueWithUnit, sideName } from "../values.ts";

export const VIEW_PREFERENCE = "body-chart-view";

/** The view this device showed last, or the first one. */
export function rememberedView(
  views: readonly ChartViewItem[],
): ChartViewItem | undefined {
  const id = readPreference(
    VIEW_PREFERENCE,
    views.map((v) => v.id),
    views[0]?.id ?? "",
  );
  return views.find((v) => v.id === id);
}

/** What `seriesPoints` is asked for: the references without their display fields. */
export function seriesRefs(view: ChartViewItem | undefined): SeriesRef[] {
  return (view?.series ?? []).map(toRef);
}

function toRef(s: ResolvedSeries): SeriesRef {
  return s.kind === "metric"
    ? { kind: "metric", metricId: s.metricId, side: s.side }
    : { kind: "exercise", exerciseId: s.exerciseId, metric: s.metric };
}

/** The series as a view stores it. */
export function toViewSeries(s: ResolvedSeries): ViewSeries {
  return { ...toRef(s), smoothing: s.smoothing };
}

export function seriesLabel(s: ResolvedSeries): string {
  return s.kind === "metric"
    ? sideName(s.name, s.side)
    : i18n.t("body.chart.exerciseSeries", {
        name: s.name,
        metric: metricLabel(s.metric),
      });
}

/** Each side of each metric that has values and isn't in `taken`. */
export function addableMetricSeries(
  metrics: readonly MetricItem[],
  taken: readonly SeriesRef[],
): { ref: MetricSeriesRef; metric: MetricItem; label: string }[] {
  const keys = new Set(taken.map(seriesKey));
  return metrics.flatMap((metric) =>
    metric.sides.flatMap(({ side }) => {
      const ref: MetricSeriesRef = {
        kind: "metric",
        metricId: metric.id,
        side: metric.sided ? side : null,
      };
      return keys.has(seriesKey(ref))
        ? []
        : [{ ref, metric, label: sideName(metric.name, ref.side) }];
    }),
  );
}

const PERCENT = {
  maximumFractionDigits: 1,
  signDisplay: "exceptZero",
} as const;

export function formatPercent(value: number): string {
  return i18n.t("body.chart.percent", {
    value: numberFormat(PERCENT).format(value),
  });
}

export function formatPercentTrend(perDay: number): string {
  return i18n.t("body.chart.percentTrendCompact", {
    value: numberFormat(PERCENT).format(perDay * DAYS_PER_MONTH),
  });
}

/**
 * The chart's series of a view: its points from `from` on, in storage units,
 * with the texts that show them in display units.
 */
export function chartSeries(
  view: ChartViewItem,
  data: readonly SeriesData[],
  units: DisplayUnits,
  from: number | null,
): MultiSeries[] {
  const byKey = new Map(data.map((d) => [d.key, d.points]));
  return view.series.map((s, i) => {
    const all = byKey.get(seriesKey(s)) ?? [];
    const smoothed = smoothedFrom(all, s.smoothing, from);
    return {
      id: seriesKey(s),
      label: seriesLabel(s),
      color: seriesColor(i),
      points: all
        .filter((p) => from === null || p.at >= from)
        .map((p) => ({ t: p.at, v: p.value })),
      ...(smoothed && { smoothed }),
      ...(s.kind === "metric"
        ? {
            formatValue: (v: number) => formatValueWithUnit(v, s, units),
            formatTrend: (perDay: number) => {
              const value = formatChange(perDay * DAYS_PER_MONTH, s, units);
              const unit = metricDisplayUnit(s.unit, units);
              return unit
                ? i18n.t("body.chart.trendCompact", { value, unit })
                : i18n.t("body.chart.trendCompactNoUnit", { value });
            },
          }
        : {
            formatValue: (v: number) => formatMetric(s.metric, v, units.weight),
            formatTrend: (perDay: number) =>
              formatTrendRate(s.metric, perDay, units.weight, true),
          }),
    };
  });
}
