import {
  latestAtOrBefore,
  scaleToUnit,
  type ValueRange,
  valueRange,
} from "@workout-logger/core";
import type { LineSeriesOption, ScatterSeriesOption } from "echarts/charts";
import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { dateFormat } from "../../lib/format.ts";
import { useMediaQuery } from "../../lib/use-media-query.ts";
import { stackedAxis } from "./axis.ts";
import { ChartFrame, DEFAULT_HEIGHT } from "./frame.tsx";
import {
  AXIS_LABELS,
  MIN_FULLSCREEN_PANEL_HEIGHT,
  PANEL_GAP,
  PANEL_HEIGHT,
  SHOW_ZOOM_SLIDER,
  STACKED_TOP,
  stackedHeight,
  useCompactTooltip,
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
import { dataKey, formatSpan, type Span, seriesSpan } from "./range.ts";
import { type ChartTheme, useChartTheme } from "./theme.ts";
import { linearTrend } from "./trend.ts";
import type {
  MultiSeries,
  MultiSeriesStats,
  MultiTimeChartProps,
  TimePoint,
} from "./types.ts";
import {
  resizeChartNow,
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
const PANEL_LEFT = 62;

const RAW_SUFFIX = ":raw";

/** The line a series draws: its smoothed values when it has them. */
const lineOf = (s: MultiSeries) => s.smoothed ?? s.points;

const at = (points: readonly TimePoint[]) =>
  points.map((p) => ({ at: p.t, value: p.v }));

/** Escapes ECharts rich-text delimiters so arbitrary names render literally. */
const escapeRich = (text: string) =>
  text.replaceAll("{", "｛").replaceAll("}", "｝");

export default function EChartsMultiTimeChart(props: MultiTimeChartProps) {
  const { t } = useTranslation();
  const theme = useChartTheme();
  const compact = useCompactTooltip();
  const slider = useMediaQuery(SHOW_ZOOM_SLIDER);
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const chart = useEChart(el, slider);
  const range = useVisibleRange(chart);
  const [boxHeight, syncBoxHeight] = useHeight(
    props.mode === "stacked" ? el : null,
  );
  const series = props.series.filter((s) => s.points.length > 0);
  const overlay = props.mode === "overlay";
  const scaled = props.mode === "scaled";
  const from = range?.start ?? Number.NEGATIVE_INFINITY;
  const to = range?.end ?? Number.POSITIVE_INFINITY;
  const fullSpan = seriesSpan(series);

  let shown: MultiSeries[];
  const scaleById = new Map<string, ValueRange>();
  if (overlay) {
    shown = series.map((s) => rebased(s, from));
  } else if (scaled) {
    const entries = series.map((s) => scaledSeries(s, from, to));
    shown = entries.map((e) => e.series);
    for (const e of entries) {
      if (e.bounds) scaleById.set(e.source.id, e.bounds);
    }
  } else {
    shown = series;
  }

  const option = overlay
    ? overlayOption(props, shown, theme, fullSpan, compact, slider)
    : scaled
      ? scaledOption(
          props,
          shown,
          theme,
          fullSpan,
          {
            low: t("ui.chart.scaleLow"),
            high: t("ui.chart.scaleHigh"),
          },
          compact,
          slider,
        )
      : stackedOption(props, shown, theme, boxHeight, range, compact, slider);
  // Before the zoom reset, so the reset applies to the new data.
  useChartOption(chart, option, true);
  const zoom = useZoomReset(chart, `${props.mode},${dataKey(series)}`);

  // Scaled mode draws 0..1 but states each series' trend in its own real units.
  const trendSource = overlay ? shown : series;
  const stats = new Map<string, MultiSeriesStats>();
  for (const s of trendSource) {
    const bounds = scaled ? scaleById.get(s.id) : undefined;
    const rangeText = bounds
      ? bounds.min === bounds.max
        ? s.formatValue(bounds.min)
        : t("ui.chart.valueRange", {
            min: s.formatValue(bounds.min),
            max: s.formatValue(bounds.max),
          })
      : undefined;
    const format = overlay ? props.formatPercentTrend : s.formatTrend;
    const trend = linearTrend(lineOf(s), range?.start, range?.end);
    const trendText = format && trend ? format(trend.perDay) : undefined;
    stats.set(s.id, {
      id: s.id,
      ...(rangeText && { range: rangeText }),
      ...(trendText && { trend: trendText }),
    });
  }

  const span = range ?? fullSpan;
  const height =
    props.height ??
    (props.mode === "stacked"
      ? stackedHeight(series.length, PANEL_HEIGHT, slider)
      : DEFAULT_HEIGHT);
  // Full-screen stacked mode scrolls instead of crushing 5-6 panels to slivers.
  const minHeight =
    height === "fill" && props.mode === "stacked"
      ? stackedHeight(series.length, MIN_FULLSCREEN_PANEL_HEIGHT, slider)
      : undefined;

  return (
    <>
      <ChartFrame
        label={props.label}
        height={height}
        minHeight={minHeight}
        chartRef={setEl}
        range={span && formatSpan(span)}
        onReset={zoom.zoomed ? zoom.reset : undefined}
        resize={props.resize}
        onResizeCommit={(h, live) => {
          const targetHeight = h ?? el?.clientHeight;
          const willReflowPanels =
            props.mode === "stacked" &&
            targetHeight !== undefined &&
            targetHeight !== boxHeight;
          resizeChartNow(chart, el, {
            ...(h !== undefined && { height: h }),
            flush: !willReflowPanels,
          });
          if (willReflowPanels) {
            if (live) flushSync(syncBoxHeight);
            else syncBoxHeight();
          }
        }}
      />
      {props.renderFooter ? (
        props.renderFooter({ stats, zoomed: zoom.zoomed })
      ) : (
        <DefaultLegend
          series={series}
          stats={stats}
          zoomed={zoom.zoomed}
          theme={theme}
        />
      )}
    </>
  );
}

/** Compact one-row-per-series legend used when the caller doesn't supply one. */
function DefaultLegend(props: {
  series: readonly MultiSeries[];
  stats: ReadonlyMap<string, MultiSeriesStats>;
  zoomed: boolean;
  theme: ChartTheme;
}) {
  const { t } = useTranslation();
  const rows = props.series
    .map((s) => ({ series: s, stat: props.stats.get(s.id) }))
    .filter(({ stat }) => stat?.range || stat?.trend);
  if (rows.length === 0) return null;
  return (
    <div className="pt-2">
      <ul
        aria-label={t("ui.chart.seriesSummary")}
        className="tabular flex flex-col gap-1 text-sm text-ink-muted"
      >
        {rows.map(({ series: s, stat }) => (
          <li
            key={s.id}
            className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5"
          >
            <span className="flex min-w-0 items-center gap-1.5 font-medium text-ink">
              <span
                aria-hidden
                className="size-2.5 shrink-0 rounded-full"
                style={{ background: props.theme.colors[s.color] }}
              />
              <span className="truncate">{s.label}</span>
            </span>
            <span className="flex shrink-0 items-baseline gap-2.5 text-xs sm:text-sm">
              {stat?.range && <span>{stat.range}</span>}
              {stat?.trend && (
                <span className="font-medium text-ink">{stat.trend}</span>
              )}
            </span>
          </li>
        ))}
      </ul>
      {props.zoomed && (
        <p className="pt-1 text-xs text-ink-muted">
          {t("ui.chart.shownRangeNote")}
        </p>
      )}
    </div>
  );
}

/** The element's height in CSS pixels, kept current. */
function useHeight(el: HTMLElement | null): [number, () => void] {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    if (!el) return;
    const observer = new ResizeObserver(() => setHeight(el.clientHeight));
    observer.observe(el);
    setHeight(el.clientHeight);
    return () => observer.disconnect();
  }, [el]);
  const sync = () => {
    if (el) setHeight(el.clientHeight);
  };
  return [height, sync];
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

/**
 * The series scaled so its drawn line spans 0..1 within `[from, to]`. Raw
 * points take the same bounds so they stay around the smoothed line.
 */
function scaledSeries(
  s: MultiSeries,
  from: number,
  to: number,
): {
  source: MultiSeries;
  series: MultiSeries;
  bounds: ValueRange | undefined;
} {
  const bounds = valueRange(at(lineOf(s)), from, to);
  if (!bounds) {
    return {
      source: s,
      series: { ...s, points: [], ...(s.smoothed && { smoothed: [] }) },
      bounds: undefined,
    };
  }
  const map = (points: readonly TimePoint[]) =>
    scaleToUnit(at(points), bounds).map((p, i) => ({
      ...points[i],
      t: p.at,
      v: p.value,
    }));
  return {
    source: s,
    series: {
      ...s,
      points: map(s.points),
      ...(s.smoothed && { smoothed: map(s.smoothed) }),
    },
    bounds,
  };
}

interface AxisParam {
  axisValue?: number | string;
}

/** Omits the year when `at` shares the crosshair's year, already in the heading. */
function formatOlderDay(
  at: number,
  refTime: number,
  formatDay: (t: number) => string,
) {
  if (new Date(at).getFullYear() === new Date(refTime).getFullYear()) {
    return dateFormat({ day: "numeric", month: "short" }).format(at);
  }
  return formatDay(at);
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
  compact: boolean,
) {
  const overlay = props.mode === "overlay";
  const scaled = props.mode === "scaled";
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
        if (scaled && !value) return [];
        const pointDay = props.formatDay(point.at);
        const details = [
          overlay && value ? s.formatValue(value.value) : null,
          pointDay !== day
            ? compact
              ? formatOlderDay(point.at, time, props.formatDay)
              : pointDay
            : null,
        ].filter((d) => d !== null);
        return [
          {
            color: theme.colors[s.color],
            label: s.label,
            value: overlay
              ? props.formatPercent(point.value)
              : scaled && value
                ? s.formatValue(value.value)
                : s.formatValue(point.value),
            ...(details.length > 0 && { detail: details.join(" · ") }),
          },
        ];
      }),
      compact,
    );
  };
}

function lineOption(
  s: MultiSeries,
  theme: ChartTheme,
  axis: number,
  clip = false,
): (LineSeriesOption | ScatterSeriesOption)[] {
  const color = theme.colors[s.color];
  const line: LineSeriesOption = {
    id: s.id,
    name: s.label,
    type: "line",
    xAxisIndex: axis,
    yAxisIndex: axis,
    data: lineOf(s).map((p) => [p.t, p.v]),
    clip,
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
      clip,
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
  range: Span | null,
  compact: boolean,
  slider: boolean,
) {
  const count = shown.length;
  const reserved = AXIS_LABELS + zoomSpace(slider);
  // In a box of another height (resized or full screen), panels share what is left.
  const panel =
    boxHeight > 0 && count > 0
      ? Math.max(
          48,
          (boxHeight - STACKED_TOP - reserved - (count - 1) * PANEL_GAP) /
            count,
        )
      : PANEL_HEIGHT;
  const splitNumber = Math.max(2, Math.min(5, Math.round(panel / 50)));
  const indexes = shown.map((_, i) => i);
  // One range for every panel: the zoom is a share of each axis' range, so
  // axes fitted to their own series would put a day at different places.
  const span = seriesSpan(shown);
  return {
    ...baseOption(theme),
    axisPointer: { link: [{ xAxisIndex: indexes }] },
    title: shown.map((s, i) => ({
      left: PANEL_LEFT,
      top: STACKED_TOP + i * (panel + PANEL_GAP) - 18,
      padding: 0,
      text: `{dot|●} {name|${escapeRich(s.label)}}`,
      textStyle: {
        rich: {
          dot: {
            color: theme.colors[s.color],
            fontSize: 10,
            lineHeight: 14,
            verticalAlign: "middle",
          },
          name: {
            color: theme.colors.ink,
            fontFamily: theme.font,
            fontSize: 12,
            fontWeight: 600,
            lineHeight: 14,
            verticalAlign: "middle",
          },
        },
      },
    })),
    grid: shown.map((_, i) => ({
      left: PANEL_LEFT,
      right: 4,
      top: STACKED_TOP + i * (panel + PANEL_GAP),
      height: panel,
      outerBoundsMode: "none",
    })),
    xAxis: [
      ...shown.map((_, i) => ({
        ...timeAxis(theme),
        ...(span && { min: span.start, max: span.end }),
        gridIndex: i,
        ...(i < count - 1 && { axisLabel: { show: false } }),
      })),
      // Top boundary line of each panel; the bottom xAxis line closes it.
      ...shown.map((_, i) => ({
        type: "value" as const,
        min: 0,
        max: 1,
        gridIndex: i,
        position: "top" as const,
        silent: true,
        axisLine: { show: true, lineStyle: { color: theme.rule } },
        axisTick: { show: false },
        axisLabel: { show: false },
        splitLine: { show: false },
        axisPointer: { show: false },
      })),
    ],
    yAxis: shown.map((s, i) => {
      const base = valueAxis(theme, s.formatValue);
      const axis = stackedAxis(s, range, panel, s.formatValue);
      return {
        ...base,
        gridIndex: i,
        splitLine: { lineStyle: { color: alpha(theme.rule, 0.55), width: 1 } },
        ...(axis
          ? {
              min: axis.min,
              max: axis.max,
              axisTick: { show: false, customValues: axis.interior },
              axisLabel: {
                ...base.axisLabel,
                customValues: axis.labels,
              },
            }
          : { scale: true, splitNumber }),
      };
    }),
    dataZoom: zoomOptions(theme, indexes, slider).map((z) =>
      z.type === "slider" ? { ...z, left: PANEL_LEFT } : z,
    ),
    tooltip: {
      ...tooltip(theme, "line", compact),
      formatter: tooltipFormatter(props, shown, theme, compact),
    },
    series: shown.flatMap((s, i) => lineOption(s, theme, i)),
  };
}

function scaledOption(
  props: MultiTimeChartProps,
  shown: readonly MultiSeries[],
  theme: ChartTheme,
  fullSpan: Span | undefined,
  labels: { low: string; high: string },
  compact: boolean,
  slider: boolean,
) {
  return {
    ...baseOption(theme),
    title: [],
    grid: [grid(true, slider)],
    xAxis: [
      {
        ...timeAxis(theme),
        ...(fullSpan && { min: fullSpan.start, max: fullSpan.end }),
      },
    ],
    yAxis: [
      {
        ...valueAxis(theme, (v) =>
          v === 0 ? labels.low : v === 1 ? labels.high : "",
        ),
        min: 0,
        max: 1,
        interval: 0.25,
      },
    ],
    dataZoom: zoomOptions(theme, [0], slider),
    tooltip: {
      ...tooltip(theme, "line", compact),
      formatter: tooltipFormatter(props, shown, theme, compact),
    },
    series: shown.flatMap((s) => lineOption(s, theme, 0, true)),
  };
}

function overlayOption(
  props: MultiTimeChartProps,
  shown: readonly MultiSeries[],
  theme: ChartTheme,
  fullSpan: Span | undefined,
  compact: boolean,
  slider: boolean,
) {
  return {
    ...baseOption(theme),
    title: [],
    grid: [grid(true, slider)],
    xAxis: [
      {
        ...timeAxis(theme),
        ...(fullSpan && { min: fullSpan.start, max: fullSpan.end }),
      },
    ],
    yAxis: [{ ...valueAxis(theme, props.formatPercent), scale: true }],
    dataZoom: zoomOptions(theme, [0], slider),
    tooltip: {
      ...tooltip(theme, "line", compact),
      formatter: tooltipFormatter(props, shown, theme, compact),
    },
    series: shown.flatMap((s) => lineOption(s, theme, 0)),
  };
}
