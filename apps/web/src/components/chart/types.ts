import type { ReactNode } from "react";
import type { ChartColor } from "./theme.ts";

/**
 * The chart API the screens use. It doesn't depend on the charting library,
 * so screens don't change if the library does.
 */

/**
 * CSS pixels, or `fill` for the height a flex column leaves over. Text
 * below the chart, such as a trend's rate, comes out of that height too.
 */
export type ChartHeight = number | "fill";

/** Vertical drag/keyboard resizing of a chart's box, persisted by the caller. */
export interface ChartResize {
  min: number;
  max: number;
  /** Saves a height chosen by dragging or keyboard steps. */
  onResize: (height: number) => void;
  /** Goes back to the default height (double-click or Home). */
  onReset?: () => void;
}

export interface TimePoint {
  /** Epoch ms. */
  t: number;
  v: number;
  /** Tooltip text after the value, e.g. the set behind an e1RM: "100 kg × 6". */
  detail?: string;
}

export interface TimeSeries {
  id: string;
  label: string;
  /** Sorted by `t`. Several points may share a `t`. */
  points: readonly TimePoint[];
  /** `line` connects the points and marks each one; `points` only marks them. */
  kind: "line" | "points";
  color: ChartColor;
  /**
   * A line drawn over the points, e.g. their trailing mean. The points then
   * show as faint dots, whatever the `kind`.
   */
  smoothed?: readonly TimePoint[];
  /**
   * Draws a least-squares line through the points in view, refitted on
   * zoom, and states its rate below the chart (`formatTrend`).
   */
  trend?: boolean;
}

export interface TimeChartProps {
  series: readonly TimeSeries[];
  /** Accessible name, e.g. "Best e1RM per session". */
  label: string;
  /** Axis and tooltip text for a value, e.g. "102.5 kg". */
  formatValue: (v: number) => string;
  /** Tooltip text for a time; the axis picks its own granularity. */
  formatTime: (t: number) => string;
  /** Text for a trend's rate of change per day, e.g. "+0.8 kg per month". */
  formatTrend?: (perDay: number) => string;
  height?: ChartHeight;
  resize?: ChartResize;
  /** Tapping or clicking a point. */
  onSelect?: (seriesId: string, index: number) => void;
}

/** A series of a `MultiTimeChart`, with its own unit. */
export interface MultiSeries {
  id: string;
  label: string;
  /** Sorted by `t`. */
  points: readonly TimePoint[];
  color: ChartColor;
  /**
   * The line to draw instead of one through `points`, which then stay as
   * faint dots under it.
   */
  smoothed?: readonly TimePoint[];
  /** Axis and tooltip text for a value, e.g. "102.5 kg". */
  formatValue: (v: number) => string;
  /** Text for the trend's rate per day, e.g. "+0.8 kg per month". */
  formatTrend?: (perDay: number) => string;
}

/** Computed range and trend for one series of a `MultiTimeChart` in the visible window. */
export interface MultiSeriesStats {
  id: string;
  /** Real value bounds in view (only in `scaled` mode when points exist). */
  range?: string | undefined;
  /** Trend rate in view, formatted by `formatTrend` or `formatPercentTrend`. */
  trend?: string | undefined;
}

export interface MultiTimeChartProps {
  series: readonly MultiSeries[];
  /**
   * `stacked`: a panel per series, each with its own value axis, on one time
   * axis. `scaled`: one panel, each series scaled to its own min–max in view.
   * `overlay`: one panel, each series as % change from its first value in view.
   */
  mode: "stacked" | "scaled" | "overlay";
  /** Accessible name. */
  label: string;
  /** Tooltip heading for a time. */
  formatTime: (t: number) => string;
  /** A time's day, to name the day of a value older than the crosshair. */
  formatDay: (t: number) => string;
  /** Overlay mode's axis and tooltip text, e.g. "+3.2 %". */
  formatPercent: (v: number) => string;
  /** Overlay mode's trend text for a rate in percentage points per day. */
  formatPercentTrend?: (perDay: number) => string;
  /** By default stacked panels take a fixed height each. */
  height?: ChartHeight;
  resize?: ChartResize;
  /** Replaces the default legend/stats below the chart (e.g. with interactive rows). */
  renderFooter?: (info: {
    stats: ReadonlyMap<string, MultiSeriesStats>;
    zoomed: boolean;
  }) => ReactNode;
}

export interface Bar {
  x: number;
  v: number;
}

export interface BarChartProps {
  bars: readonly Bar[];
  /**
   * `time`: `x` is the epoch ms of a UTC midnight, one bar per week. Long
   * ranges can be zoomed. `category`: `x` is a label value, one bar each.
   */
  xKind: "time" | "category";
  label: string;
  formatX: (x: number) => string;
  /** Tooltip text for a value, e.g. "3 sessions". */
  formatValue: (v: number) => string;
  /** Axis text for a value, e.g. "3"; `formatValue` if not given. */
  formatTick?: (v: number) => string;
  /** A horizontal line across the chart, e.g. the average. */
  reference?: { value: number; label: string };
  color?: ChartColor;
  height?: ChartHeight;
  resize?: ChartResize;
}
