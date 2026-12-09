import type { Span } from "./range.ts";
import type { MultiSeries } from "./types.ts";

/**
 * Clearance in CSS pixels between a panel's top/bottom edge labels (12 px
 * tall, tucked inside the panel) and any centered interior tick label.
 */
const INTERIOR_MARGIN_PX = 28;
/** Minimum vertical distance in CSS pixels between adjacent interior ticks. */
const MIN_TICK_STEP_PX = 22;
/** Ideal vertical distance in CSS pixels between adjacent value ticks. */
const TARGET_TICK_STEP_PX = 40;
const MAX_INTERIOR_TICKS = 4;
const NICE_STEPS = [1, 2, 2.5, 5] as const;

export interface StackedYAxis {
  min: number;
  max: number;
  /** All tick labels to show: `[min, ...interior, max]`. */
  labels: number[];
  /** Interior tick values for subtle horizontal guide lines. */
  interior: number[];
}

/**
 * Exact data bounds and interior ticks for a stacked panel's value axis.
 *
 * Each panel spans `[dMin, dMax]` directly so the curve touches the panel's
 * top and bottom boundary lines and shows its actual min and max values there.
 * Nice interior ticks fill the middle when they fit clear of the edge labels.
 */
export function stackedAxis(
  series: Pick<MultiSeries, "points" | "smoothed">,
  range: Span | null,
  panelHeight: number,
  formatValue: (v: number) => string,
): StackedYAxis | undefined {
  const extent = visibleExtent(series, range);
  if (!extent) return undefined;
  const [dMin, dMax] = extent;

  const [min, max] = tightBounds(dMin, dMax);
  const interior = pickInteriorTicks(min, max, panelHeight, formatValue);
  const labels = dedupeLabels([min, ...interior, max], formatValue);
  return { min, max, labels, interior };
}

function visibleExtent(
  series: Pick<MultiSeries, "points" | "smoothed">,
  range: Span | null,
): [number, number] | undefined {
  // 1 ms tolerance against floating-point drift from ECharts' zoom percentages.
  const start = range ? range.start - 1 : Number.NEGATIVE_INFINITY;
  const end = range ? range.end + 1 : Number.POSITIVE_INFINITY;
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  const scan = (points: readonly { t: number; v: number }[]) => {
    for (const p of points) {
      if (p.t < start || p.t > end) continue;
      if (p.v < min) min = p.v;
      if (p.v > max) max = p.v;
    }
  };
  scan(series.points);
  if (series.smoothed) scan(series.smoothed);
  return min <= max ? [min, max] : undefined;
}

function roundToStep(value: number, step: number): number {
  const decimals = Math.max(0, -Math.floor(Math.log10(step)) + 1);
  return Number(value.toFixed(Math.min(10, decimals)));
}

function tightBounds(dMin: number, dMax: number): [number, number] {
  if (dMax > dMin) return [dMin, dMax];
  const pad =
    Math.abs(dMin) >= 1
      ? Math.max(1, Math.round(Math.abs(dMin) * 0.05))
      : dMin === 0
        ? 1
        : Number((Math.abs(dMin) * 0.1).toPrecision(1));
  return [roundToStep(dMin - pad, pad), roundToStep(dMax + pad, pad)];
}

function pickInteriorTicks(
  min: number,
  max: number,
  height: number,
  formatValue: (v: number) => string,
): number[] {
  const span = max - min;
  const marginVal = (span * INTERIOR_MARGIN_PX) / height;
  const lo = min + marginVal;
  const hi = max - marginVal;
  if (hi <= lo) return [];

  const target = Math.max(
    1,
    Math.min(MAX_INTERIOR_TICKS, Math.round(height / TARGET_TICK_STEP_PX) - 1),
  );
  const baseExp = Math.floor(Math.log10(span / (target + 1)));
  const edgeLabels = new Set([formatValue(min), formatValue(max)]);

  let best: { ticks: number[]; score: number } | undefined;
  for (let exp = baseExp - 1; exp <= baseExp + 2; exp++) {
    const pow = 10 ** exp;
    for (const mantissa of NICE_STEPS) {
      const step = Number((mantissa * pow).toPrecision(12));
      if ((step / span) * height < MIN_TICK_STEP_PX) continue;
      const first = Math.ceil(lo / step - 1e-9);
      const last = Math.floor(hi / step + 1e-9);
      const count = last - first + 1;
      if (count < 1 || count > MAX_INTERIOR_TICKS) continue;

      const ticks: number[] = [];
      for (let i = first; i <= last; i++) {
        ticks.push(roundToStep(i * step, step));
      }
      const seen = new Set(edgeLabels);
      let duplicate = false;
      for (const t of ticks) {
        const label = formatValue(t);
        if (seen.has(label)) {
          duplicate = true;
          break;
        }
        seen.add(label);
      }
      if (duplicate) continue;

      const firstTick = ticks[0];
      const lastTick = ticks.at(-1);
      if (firstTick === undefined || lastTick === undefined) continue;
      const mid = (min + max) / 2;
      const centerOffset = Math.abs((firstTick + lastTick) / 2 - mid) / span;
      const score =
        Math.abs(count - target) +
        (mantissa === 2.5 ? 0.35 : 0) +
        centerOffset * 0.4;
      if (!best || score < best.score) best = { ticks, score };
    }
  }
  return best?.ticks ?? [];
}

function dedupeLabels(
  values: number[],
  formatValue: (v: number) => string,
): number[] {
  const seen = new Set<string>();
  return values.filter((v) => {
    const label = formatValue(v);
    if (seen.has(label)) return false;
    seen.add(label);
    return true;
  });
}
