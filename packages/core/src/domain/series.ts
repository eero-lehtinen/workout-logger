/** Functions over a time series: points sorted by `at`, oldest first. */

export interface SeriesPoint {
  /** Epoch ms. */
  at: number;
  value: number;
}

export const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Each point replaced by the mean of the points in the `windowMs` before it,
 * itself included. The window is a time span, not a point count, so a gap in
 * the data doesn't stretch it over older values. Without a window the
 * points are returned as they are.
 */
export function trailingMean(
  points: readonly SeriesPoint[],
  windowMs: number,
): SeriesPoint[] {
  if (windowMs <= 0) return [...points];
  const result: SeriesPoint[] = [];
  let start = 0;
  let sum = 0;
  for (const [i, point] of points.entries()) {
    sum += point.value;
    while ((points[start] as SeriesPoint).at <= point.at - windowMs) {
      sum -= (points[start] as SeriesPoint).value;
      start++;
    }
    result.push({ at: point.at, value: sum / (i - start + 1) });
  }
  return result;
}

/**
 * The points from `from` on as % change from the first of them. Empty when
 * there is none, or when that first value is zero.
 */
export function percentChange(
  points: readonly SeriesPoint[],
  from: number,
): SeriesPoint[] {
  const visible = points.slice(firstIndexFrom(points, from));
  const base = visible[0]?.value;
  if (!base) return [];
  return visible.map((p) => ({ at: p.at, value: (p.value / base - 1) * 100 }));
}

/** The newest point at or before `at`. */
export function latestAtOrBefore<P extends SeriesPoint>(
  points: readonly P[],
  at: number,
): P | undefined {
  return points[firstIndexFrom(points, at + 1) - 1];
}

export interface SeriesChange {
  first: SeriesPoint;
  last: SeriesPoint;
  /** `last.value - first.value`. */
  delta: number;
}

/**
 * From the first point to the last within `[from, to]`. Undefined with
 * fewer than two points there.
 */
export function changeOver(
  points: readonly SeriesPoint[],
  from: number,
  to: number = Number.POSITIVE_INFINITY,
): SeriesChange | undefined {
  const first = points[firstIndexFrom(points, from)];
  const last = latestAtOrBefore(points, to);
  if (!first || !last || last.at <= first.at) return undefined;
  return { first, last, delta: last.value - first.value };
}

export interface ValueRange {
  min: number;
  max: number;
}

/**
 * Lowest and highest value of `points` within `[from, to]`. Undefined when
 * no point falls in the range.
 */
export function valueRange(
  points: readonly SeriesPoint[],
  from: number = Number.NEGATIVE_INFINITY,
  to: number = Number.POSITIVE_INFINITY,
): ValueRange | undefined {
  const start = firstIndexFrom(points, from);
  const end = firstIndexAfter(points, to);
  if (start >= end) return undefined;
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (let i = start; i < end; i++) {
    const v = (points[i] as SeriesPoint).value;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return { min, max };
}

/**
 * Scales `points` linearly so `range.min` is 0 and `range.max` is 1. When
 * `min === max`, every point lands at 0.5.
 */
export function scaleToUnit(
  points: readonly SeriesPoint[],
  range: ValueRange,
): SeriesPoint[] {
  const span = range.max - range.min;
  if (span === 0) return points.map((p) => ({ at: p.at, value: 0.5 }));
  return points.map((p) => ({
    at: p.at,
    value: (p.value - range.min) / span,
  }));
}

/** Index of the first point with `at >= from`; `points.length` if none. */
function firstIndexFrom(points: readonly SeriesPoint[], from: number): number {
  let low = 0;
  let high = points.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if ((points[mid] as SeriesPoint).at < from) low = mid + 1;
    else high = mid;
  }
  return low;
}

/** Index of the first point with `at > at`; `points.length` if none. */
function firstIndexAfter(points: readonly SeriesPoint[], at: number): number {
  let low = 0;
  let high = points.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if ((points[mid] as SeriesPoint).at <= at) low = mid + 1;
    else high = mid;
  }
  return low;
}
