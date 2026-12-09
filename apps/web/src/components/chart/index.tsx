import { lazy, Suspense } from "react";
import { ChartFrame, DEFAULT_HEIGHT } from "./frame.tsx";
import { stackedHeight } from "./layout.ts";
import type {
  BarChartProps,
  MultiTimeChartProps,
  TimeChartProps,
} from "./types.ts";

// ECharts is loaded only by screens that draw a chart.
const LazyTimeChart = lazy(() => import("./time-chart.tsx"));
const LazyMultiTimeChart = lazy(() => import("./multi-time-chart.tsx"));
const LazyBarChart = lazy(() => import("./bar-chart.tsx"));

// Fallbacks keep the range row's space, so the page doesn't shift on load.

export function TimeChart(props: TimeChartProps) {
  return (
    <Suspense
      fallback={
        <ChartFrame label={props.label} height={props.height} range="" />
      }
    >
      <LazyTimeChart {...props} />
    </Suspense>
  );
}

export function BarChart(props: BarChartProps) {
  return (
    <Suspense
      fallback={
        <ChartFrame
          label={props.label}
          height={props.height}
          range={props.xKind === "time" ? "" : undefined}
        />
      }
    >
      <LazyBarChart {...props} />
    </Suspense>
  );
}

export function MultiTimeChart(props: MultiTimeChartProps) {
  return (
    <Suspense
      fallback={
        <ChartFrame
          label={props.label}
          height={props.height ?? multiChartHeight(props)}
          range=""
        />
      }
    >
      <LazyMultiTimeChart {...props} />
    </Suspense>
  );
}

/** The height a `MultiTimeChart` takes when it isn't given one. */
export function multiChartHeight(props: {
  mode: MultiTimeChartProps["mode"];
  series: readonly { points: readonly unknown[] }[];
}) {
  const count = props.series.filter((s) => s.points.length > 0).length;
  return props.mode === "stacked" ? stackedHeight(count) : DEFAULT_HEIGHT;
}

export { useChartHeight, useStackedChartHeight } from "./resize.ts";
export type * from "./types.ts";
