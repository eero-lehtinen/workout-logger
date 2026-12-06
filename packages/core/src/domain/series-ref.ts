import * as v from "valibot";
import type { ExerciseType, MeasurementSide } from "../schema/tables.ts";
import { historyMetrics, type SessionMetric } from "./history.ts";

/** The palette has this many colors. */
export const MAX_VIEW_SERIES = 6;

export const SMOOTHING_DAYS = [0, 7, 14, 30] as const;
/** The trailing mean's window in days; 0 is off. */
export type SmoothingDays = (typeof SMOOTHING_DAYS)[number];

/**
 * Per-session metrics a chart series can show. `reps_at_weight` is left out:
 * it needs a weight, which a reference doesn't hold.
 */
export const SERIES_EXERCISE_METRICS = [
  "best_e1rm",
  "top_weight",
  "best_reps",
  "best_duration",
  "best_distance",
] as const satisfies readonly SessionMetric[];
export type SeriesExerciseMetric = (typeof SERIES_EXERCISE_METRICS)[number];

/**
 * A metric's values. On a sided metric, `side` picks one side, or null the
 * values logged without one; on an unsided metric it is ignored.
 */
export interface MetricSeriesRef {
  kind: "metric";
  metricId: string;
  side: MeasurementSide | null;
}

/** One value per session of an exercise. */
export interface ExerciseSeriesRef {
  kind: "exercise";
  exerciseId: string;
  metric: SeriesExerciseMetric;
}

/**
 * What a chart series plots. New kinds (weekly weighted sets, sessions per
 * week) get a new `kind`.
 */
export type SeriesRef = MetricSeriesRef | ExerciseSeriesRef;

export type ViewSeries = SeriesRef & { smoothing: SmoothingDays };

const smoothing = v.optional(v.picklist(SMOOTHING_DAYS), 0);

const viewSeriesSchema = v.variant("kind", [
  v.object({
    kind: v.literal("metric"),
    metricId: v.string(),
    side: v.optional(v.nullable(v.picklist(["left", "right"])), null),
    smoothing,
  }),
  v.object({
    kind: v.literal("exercise"),
    exerciseId: v.string(),
    metric: v.picklist(SERIES_EXERCISE_METRICS),
    smoothing,
  }),
]);

/** Stable identity of a reference, e.g. for deduplication and React keys. */
export function seriesKey(ref: SeriesRef): string {
  return ref.kind === "metric"
    ? `metric:${ref.metricId}:${ref.side ?? ""}`
    : `exercise:${ref.exerciseId}:${ref.metric}`;
}

/**
 * The valid, distinct series of a stored `series_json`. Entries that don't
 * parse (written by a newer app, or damaged) are dropped, never an error.
 */
export function parseViewSeries(json: string): ViewSeries[] {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  const series: ViewSeries[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    const parsed = v.safeParse(viewSeriesSchema, entry);
    if (!parsed.success) continue;
    const key = seriesKey(parsed.output);
    if (seen.has(key)) continue;
    seen.add(key);
    series.push(parsed.output);
  }
  return series.slice(0, MAX_VIEW_SERIES);
}

/** Throws on an invalid series; drops duplicates and anything past the limit. */
export function serializeViewSeries(series: readonly ViewSeries[]): string {
  const valid = series.map((s) => v.parse(viewSeriesSchema, s));
  return JSON.stringify(parseViewSeries(JSON.stringify(valid)));
}

/** The metric an exercise series starts with: e1RM where the type has one. */
export function defaultSeriesMetric(type: ExerciseType): SeriesExerciseMetric {
  const metrics: readonly string[] = historyMetrics(type);
  return (
    SERIES_EXERCISE_METRICS.find((m) => metrics.includes(m)) ?? "best_e1rm"
  );
}

export function seriesMetrics(type: ExerciseType): SeriesExerciseMetric[] {
  const metrics: readonly string[] = historyMetrics(type);
  return SERIES_EXERCISE_METRICS.filter((m) => metrics.includes(m));
}
