import { latestAtOrBefore } from "@workout-logger/core";
import type { LineSeriesOption, ScatterSeriesOption } from "echarts/charts";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChartFrame, DEFAULT_HEIGHT } from "./frame.tsx";
import {
  AXIS_LABELS,
  PANEL_GAP,
  PANEL_HEIGHT,
  PLOT_TOP,
  stackedHeight,
  zoomSpace,
} from "./layout.ts";
import {
  alpha,
  baseOption,
  grid,
  timeAxis,
  tooltip,
  tooltipHtml,
  valueAxis,
  zoomOptions,
} from "./options.ts";
import { dataKey, formatSpan, seriesSpan } from "./range.ts";
import { type ChartTheme, useChartTheme } from "./theme.ts";
import { linearTrend } from "./trend.ts";
import type { MultiSeries, MultiTimeChartProps, TimePoint } from "./types.ts";
import {
  useChartOption,
  useEChart,
  useVisibleRange,
  useZoomReset,
} from "./use-echart.ts";

/**
 * Stacked panels share a left edge, so their plots line up under one
 * crosshair; a grid that fits its own labels would start wherever its
 * widest label ends.
 */
const PANEL_LEFT = 58;

const RAW_SUFFIX = ":raw";

/** The line a series draws: its smoothed values when it has them. */
const lineOf = (s: MultiSeries) => s.smoothed ?? s.points;

const at = (points: readonly TimePoint[]) =>
  points.map((p) => ({ at: p.t, value: p.v }));

export default function EChartsMultiTimeChart(props: MultiTimeChartProps) {
  const { t } = useTranslation();
  const theme = useChartTheme();
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const chart = useEChart(el);
  const range = useVisibleRange(chart);
  const boxHeight = useHeight(el);
  const series = props.series.filter((s) => s.points.length > 0);
  const overlay = props.mode === "overlay";
  const from = range?.start ?? Number.NEGATIVE_INFINITY;
  const shown = overlay ? series.map((s) => rebased(s, from)) : series;

  const option = overlay
    ? overlayOption(props, shown, theme)
    : stackedOption(props, shown, theme, boxHeight);
  // Before the zoom reset, so the reset applies to the new data.
  useChartOption(chart, option, true);
  const zoom = useZoomReset(chart, `${props.mode},${dataKey(series)}`);

  const trendText = shown
    .flatMap((s) => {
      const format = overlay ? props.formatPercentTrend : s.formatTrend;
      const trend = linearTrend(lineOf(s), range?.start, range?.end);
      return format && trend
        ? [
            t("ui.chart.seriesRate", {
              series: s.label,
              rate: format(trend.perDay),
            }),
          ]
        : [];
    })
    .join(", ");
  const span = range ?? seriesSpan(series);
  const height =
    props.height ?? (overlay ? DEFAULT_HEIGHT : stackedHeight(series.length));
  return (
    <>
      <ChartFrame
        label={props.label}
        height={height}
        chartRef={setEl}
        range={span && formatSpan(span)}
        onReset={zoom.zoomed ? zoom.reset : undefined}
      />
      {trendText && (
        <p className="tabular pt-1 text-sm text-ink-muted">
          {zoom.zoomed
            ? t("ui.chart.trendInRange", { trends: trendText })
            : trendText}
        </p>
      )}
    </>
  );
}

/** The element's height in CSS pixels, kept current. */
function useHeight(el: HTMLElement | null): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    if (!el) return;
    const observer = new ResizeObserver(() => setHeight(el.clientHeight));
    observer.observe(el);
    setHeight(el.clientHeight);
    return () => observer.disconnect();
  }, [el]);
  return height;
}

/**
 * The series as % change from its line's first value at or after `from`.
 * The raw points take the same base, so they stay around the line. A series
 * with no value there, or a zero one, keeps no points.
 */
function rebased(s: MultiSeries, from: number): MultiSeries {
  const base = lineOf(s).find((p) => p.t >= from)?.v;
  const scale = (points: readonly TimePoint[]) =>
    base
      ? points.map((p) => ({ ...p, v: (p.v / base - 1) * 100 }))
      : ([] as TimePoint[]);
  return {
    ...s,
    points: scale(s.points),
    ...(s.smoothed && { smoothed: scale(s.smoothed) }),
  };
}

interface AxisParam {
  axisValue?: number | string;
}

/**
 * Series are measured on different days, so the tooltip gives each one's
 * latest value at or before the crosshair, with its day when that is an
 * earlier one.
 */
function tooltipFormatter(
  props: MultiTimeChartProps,
  shown: readonly MultiSeries[],
  theme: ChartTheme,
) {
  const overlay = props.mode === "overlay";
  const actual = new Map(props.series.map((s) => [s.id, s]));
  return (raw: unknown) => {
    const params = (Array.isArray(raw) ? raw : [raw]) as AxisParam[];
    const time = Number(params[0]?.axisValue);
    const day = props.formatDay(time);
    return tooltipHtml(
      theme,
      props.formatTime(time),
      shown.flatMap((s) => {
        const point = latestAtOrBefore(at(lineOf(s)), time);
        if (!point) return [];
        const source = actual.get(s.id);
        const value = source && latestAtOrBefore(at(lineOf(source)), time);
        const pointDay = props.formatDay(point.at);
        const details = [
          overlay && value ? s.formatValue(value.value) : null,
          pointDay !== day ? pointDay : null,
        ].filter((d) => d !== null);
        return [
          {
            color: theme.colors[s.color],
            label: s.label,
            value: overlay
              ? props.formatPercent(point.value)
              : s.formatValue(point.value),
            ...(details.length > 0 && { detail: details.join(" · ") }),
          },
        ];
      }),
    );
  };
}

function lineOption(
  s: MultiSeries,
  theme: ChartTheme,
  axis: number,
): (LineSeriesOption | ScatterSeriesOption)[] {
  const color = theme.colors[s.color];
  const line: LineSeriesOption = {
    id: s.id,
    name: s.label,
    type: "line",
    xAxisIndex: axis,
    yAxisIndex: axis,
    data: lineOf(s).map((p) => [p.t, p.v]),
    symbol: "circle",
    symbolSize: 5,
    // A smoothed line's own points are means, not measurements; a dense
    // series is a line of touching dots.
    showSymbol: !s.smoothed && s.points.length <= 60,
    lineStyle: { color, width: 2 },
    itemStyle: { color },
    emphasis: { scale: 1.8, lineStyle: { width: 2 } },
    z: 3,
  };
  if (!s.smoothed) return [line];
  return [
    {
      id: `${s.id}${RAW_SUFFIX}`,
      type: "scatter",
      xAxisIndex: axis,
      yAxisIndex: axis,
      data: s.points.map((p) => [p.t, p.v]),
      symbolSize: 4,
      silent: true,
      itemStyle: { color: alpha(color, 0.35) },
      emphasis: { disabled: true },
      z: 2,
    },
    line,
  ];
}

function stackedOption(
  props: MultiTimeChartProps,
  shown: readonly MultiSeries[],
  theme: ChartTheme,
  boxHeight: number,
) {
  const count = shown.length;
  const reserved = AXIS_LABELS + zoomSpace();
  // In a box of another height (full screen), the panels share what is left.
  const panel =
    boxHeight > 0 && count > 0
      ? Math.max(
          48,
          (boxHeight - PLOT_TOP - reserved - (count - 1) * PANEL_GAP) / count,
        )
      : PANEL_HEIGHT;
  const indexes = shown.map((_, i) => i);
  // One range for every panel: the zoom is a share of each axis' range, so
  // axes fitted to their own series would put a day at different places.
  const span = seriesSpan(shown);
  return {
    ...baseOption(theme),
    axisPointer: { link: [{ xAxisIndex: "all" }] },
    grid: shown.map((_, i) => ({
      left: PANEL_LEFT,
      right: 4,
      top: PLOT_TOP + i * (panel + PANEL_GAP),
      height: panel,
      outerBoundsMode: "none",
    })),
    xAxis: shown.map((_, i) => ({
      ...timeAxis(theme),
      ...(span && { min: span.start, max: span.end }),
      gridIndex: i,
      ...(i < count - 1 && { axisLabel: { show: false } }),
    })),
    yAxis: shown.map((s, i) => ({
      ...valueAxis(theme, s.formatValue),
      gridIndex: i,
      scale: true,
      splitNumber: 2,
    })),
    dataZoom: zoomOptions(theme, indexes).map((z) =>
      z.type === "slider" ? { ...z, left: PANEL_LEFT } : z,
    ),
    tooltip: {
      ...tooltip(theme, "line"),
      formatter: tooltipFormatter(props, shown, theme),
    },
    series: shown.flatMap((s, i) => lineOption(s, theme, i)),
  };
}

function overlayOption(
  props: MultiTimeChartProps,
  shown: readonly MultiSeries[],
  theme: ChartTheme,
) {
  return {
    ...baseOption(theme),
    grid: [grid(true)],
    xAxis: [timeAxis(theme)],
    yAxis: [{ ...valueAxis(theme, props.formatPercent), scale: true }],
    dataZoom: zoomOptions(theme, [0]),
    tooltip: {
      ...tooltip(theme, "line"),
      formatter: tooltipFormatter(props, shown, theme),
    },
    series: shown.flatMap((s) => lineOption(s, theme, 0)),
  };
}
