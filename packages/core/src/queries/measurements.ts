import type { Kysely } from "kysely";
import { historySeries } from "../domain/history.ts";
import { compareOrder } from "../domain/position.ts";
import type { SeriesPoint } from "../domain/series.ts";
import {
  parseViewSeries,
  type SeriesRef,
  seriesKey,
  type ViewSeries,
} from "../domain/series-ref.ts";
import type {
  ChartMode,
  Database,
  ExerciseType,
  MeasurementSide,
  MeasurementSource,
} from "../schema/tables.ts";
import { readSettings } from "../settings.ts";
import { defineQuery } from "./define.ts";
import { loadPerformances } from "./performances.ts";

/** One side's values of a metric; the only entry of an unsided metric has side null. */
export interface MetricSideSummary {
  side: MeasurementSide | null;
  count: number;
  latest: SeriesPoint;
  /** Oldest first, from `pointsFrom` on; empty when points weren't asked for. */
  points: SeriesPoint[];
}

export interface MetricItem {
  id: string;
  name: string;
  /** As stored: `kg` and `cm` convert for display. */
  unit: string;
  sided: boolean;
  builtinKey: string | null;
  archived: boolean;
  /** Live measurements, all sides. */
  count: number;
  /** The sides that have values: left, right, then values without a side. */
  sides: MetricSideSummary[];
}

const SIDE_ORDER: readonly (MeasurementSide | null)[] = ["left", "right", null];

/**
 * Every live metric in list order, archived ones included, with what its
 * list row shows. `pointsFrom` also loads each side's values from that time
 * (null: all of them).
 */
export const metrics = defineQuery(
  ["metric", "measurement"],
  async (db, args: { pointsFrom?: number | null }): Promise<MetricItem[]> => {
    const rows = await db
      .selectFrom("metric")
      .select(["id", "name", "unit", "sided", "builtin_key", "archived"])
      .select("position")
      .where("deleted", "=", 0)
      .execute();
    // The newest row per metric and side, in the order `metricDetail` lists
    // them, so both agree on the latest of two values at one time.
    const summaries = await db
      .selectFrom(
        db
          .selectFrom("measurement")
          .select((eb) => [
            "id",
            "metric_id",
            "side",
            "measured_at as at",
            "value",
            eb.fn
              .countAll<number>()
              .over((o) => o.partitionBy(["metric_id", "side"]))
              .as("count"),
            eb.fn
              .agg<number>("row_number")
              .over((o) =>
                o
                  .partitionBy(["metric_id", "side"])
                  .orderBy("measured_at", "desc")
                  .orderBy("id", "desc"),
              )
              .as("rank"),
          ])
          .where("deleted", "=", 0)
          .as("ranked"),
      )
      .selectAll()
      .where("rank", "=", 1)
      .execute();
    const newer = (a: { at: number; id: string }, b: typeof a) =>
      a.at > b.at || (a.at === b.at && a.id > b.id);
    const latestId = new Map<MetricSideSummary, string>();
    const points =
      args.pointsFrom === undefined
        ? []
        : await measurementPoints(db, { from: args.pointsFrom });

    return rows.sort(compareOrder).map((metric) => {
      const sided = metric.sided === 1;
      const sides = new Map<MeasurementSide | null, MetricSideSummary>();
      for (const s of summaries) {
        if (s.metric_id !== metric.id) continue;
        const side = sided ? s.side : null;
        const current = sides.get(side);
        const currentId = current && latestId.get(current);
        const keep =
          current !== undefined &&
          currentId !== undefined &&
          newer({ at: current.latest.at, id: currentId }, s);
        const merged: MetricSideSummary = {
          side,
          count: (current?.count ?? 0) + s.count,
          latest: keep ? current.latest : { at: s.at, value: s.value },
          points: [],
        };
        latestId.set(merged, keep ? currentId : s.id);
        sides.set(side, merged);
      }
      for (const p of points) {
        if (p.metricId !== metric.id) continue;
        sides
          .get(sided ? p.side : null)
          ?.points.push({ at: p.at, value: p.value });
      }
      const listed = SIDE_ORDER.flatMap((side) => sides.get(side) ?? []);
      return {
        id: metric.id,
        name: metric.name,
        unit: metric.unit,
        sided,
        builtinKey: metric.builtin_key,
        archived: metric.archived === 1,
        count: listed.reduce((n, s) => n + s.count, 0),
        sides: listed,
      };
    });
  },
);

function measurementPoints(
  db: Kysely<Database>,
  filter: { from?: number | null; metricIds?: readonly string[] },
) {
  let query = db
    .selectFrom("measurement")
    .select(["metric_id as metricId", "side", "measured_at as at", "value"])
    .where("deleted", "=", 0);
  if (filter.from != null)
    query = query.where("measured_at", ">=", filter.from);
  if (filter.metricIds) {
    if (filter.metricIds.length === 0) return Promise.resolve([]);
    query = query.where("metric_id", "in", filter.metricIds);
  }
  return query.orderBy("measured_at").orderBy("id").execute();
}

export interface MeasurementItem {
  id: string;
  at: number;
  value: number;
  /** As stored; an unsided metric ignores it. */
  side: MeasurementSide | null;
  source: MeasurementSource;
  note: string;
}

export interface MetricDetail {
  metric: Omit<MetricItem, "count" | "sides">;
  /** Newest first. */
  measurements: MeasurementItem[];
}

/** A live metric with its measurements from `from` on (all without it). */
export const metricDetail = defineQuery(
  ["metric", "measurement"],
  async (
    db,
    args: { metricId: string; from?: number | null },
  ): Promise<MetricDetail | null> => {
    const metric = await db
      .selectFrom("metric")
      .select(["id", "name", "unit", "sided", "builtin_key", "archived"])
      .where("id", "=", args.metricId)
      .where("deleted", "=", 0)
      .executeTakeFirst();
    if (!metric) return null;
    let query = db
      .selectFrom("measurement")
      .select(["id", "measured_at as at", "value", "side", "source", "note"])
      .where("metric_id", "=", metric.id)
      .where("deleted", "=", 0);
    if (args.from != null) query = query.where("measured_at", ">=", args.from);
    const measurements = await query
      .orderBy("measured_at", "desc")
      .orderBy("id", "desc")
      .execute();
    return {
      metric: {
        id: metric.id,
        name: metric.name,
        unit: metric.unit,
        sided: metric.sided === 1,
        builtinKey: metric.builtin_key,
        archived: metric.archived === 1,
      },
      measurements,
    };
  },
);

/** A measurement as stored, deleted or not, for comparing with a file. */
export interface StoredMeasurement {
  id: string;
  metricId: string;
  at: number;
  value: number;
  side: MeasurementSide | null;
  note: string;
  deleted: boolean;
}

/**
 * Every stored measurement of the given metrics, tombstones included: an
 * import compares its rows with them (`planImport`), and a row whose
 * earlier import was undone counts as new.
 */
export const storedMeasurements = defineQuery(
  ["measurement"],
  async (
    db,
    args: { metricIds: readonly string[] },
  ): Promise<StoredMeasurement[]> => {
    if (args.metricIds.length === 0) return [];
    const rows = await db
      .selectFrom("measurement")
      .select(["id", "metric_id", "measured_at", "value", "side", "note"])
      .select("deleted")
      .where("metric_id", "in", [...args.metricIds])
      .execute();
    return rows.map((row) => ({
      id: row.id,
      metricId: row.metric_id,
      at: row.measured_at,
      value: row.value,
      side: row.side,
      note: row.note,
      deleted: row.deleted === 1,
    }));
  },
);

/** A series of a view with what its chip and axis show. */
export type ResolvedSeries = ViewSeries &
  (
    | { kind: "metric"; name: string; unit: string; sided: boolean }
    | { kind: "exercise"; name: string; exerciseType: ExerciseType }
  );

export interface ChartViewItem {
  id: string;
  name: string;
  mode: ChartMode;
  /**
   * Without the series whose metric or exercise is missing or deleted. An
   * edit saves this list, which is what removes them from the row.
   */
  series: ResolvedSeries[];
}

const CHART_MODES: ReadonlySet<string> = new Set<ChartMode>([
  "stacked",
  "scaled",
  "overlay",
]);

function parseChartMode(mode: string): ChartMode {
  return CHART_MODES.has(mode) ? (mode as ChartMode) : "stacked";
}

/** The saved charts in their order. */
export const chartViews = defineQuery(
  ["chart_view", "metric", "exercise"],
  async (db): Promise<ChartViewItem[]> => {
    const views = await db
      .selectFrom("chart_view")
      .select(["id", "name", "position", "mode", "series_json"])
      .where("deleted", "=", 0)
      .execute();
    const parsed = views
      .sort(compareOrder)
      .map((view) => ({ ...view, series: parseViewSeries(view.series_json) }));
    const refs = parsed.flatMap((view) => view.series);
    const metricsById = await liveMetrics(db, refs);
    const exercisesById = await liveExercises(db, refs);

    return parsed.map((view) => {
      const series: ResolvedSeries[] = [];
      const seen = new Set<string>();
      for (const s of view.series) {
        let resolved: ResolvedSeries;
        if (s.kind === "metric") {
          const metric = metricsById.get(s.metricId);
          if (!metric) continue;
          const sided = metric.sided === 1;
          resolved = {
            ...s,
            side: sided ? s.side : null,
            name: metric.name,
            unit: metric.unit,
            sided,
          };
        } else {
          const exercise = exercisesById.get(s.exerciseId);
          if (!exercise) continue;
          resolved = { ...s, name: exercise.name, exerciseType: exercise.type };
        }
        // Two sides of a metric that is no longer sided are one series.
        const key = seriesKey(resolved);
        if (seen.has(key)) continue;
        seen.add(key);
        series.push(resolved);
      }
      return {
        id: view.id,
        name: view.name,
        mode: parseChartMode(view.mode),
        series,
      };
    });
  },
);

async function liveMetrics(db: Kysely<Database>, refs: readonly SeriesRef[]) {
  const ids = [
    ...new Set(refs.flatMap((r) => (r.kind === "metric" ? r.metricId : []))),
  ];
  const rows = ids.length
    ? await db
        .selectFrom("metric")
        .select(["id", "name", "unit", "sided"])
        .where("id", "in", ids)
        .where("deleted", "=", 0)
        .execute()
    : [];
  return new Map(rows.map((row) => [row.id, row]));
}

async function liveExercises(db: Kysely<Database>, refs: readonly SeriesRef[]) {
  const ids = [
    ...new Set(
      refs.flatMap((r) => (r.kind === "exercise" ? r.exerciseId : [])),
    ),
  ];
  const rows = ids.length
    ? await db
        .selectFrom("exercise")
        .select(["id", "name", "type"])
        .where("id", "in", ids)
        .where("deleted", "=", 0)
        .execute()
    : [];
  return new Map(rows.map((row) => [row.id, row]));
}

export interface SeriesData {
  /** `seriesKey` of the reference. */
  key: string;
  /** Oldest first, in storage units (kg, cm, s, m). */
  points: SeriesPoint[];
}

/**
 * The points of each reference, in the order given. A reference whose metric
 * or exercise is missing or deleted has none.
 */
export const seriesPoints = defineQuery(
  [
    "metric",
    "measurement",
    "exercise",
    "session",
    "session_exercise",
    "set_log",
    "setting",
  ],
  async (db, args: { series: readonly SeriesRef[] }): Promise<SeriesData[]> => {
    const metricsById = await liveMetrics(db, args.series);
    const exercisesById = await liveExercises(db, args.series);
    const measurements = await measurementPoints(db, {
      metricIds: [...metricsById.keys()],
    });
    const settings = await readSettings(db);

    const result: SeriesData[] = [];
    for (const ref of args.series) {
      const key = seriesKey(ref);
      if (ref.kind === "metric") {
        const metric = metricsById.get(ref.metricId);
        const sided = metric?.sided === 1;
        result.push({
          key,
          points: measurements
            .filter(
              (m) =>
                m.metricId === metric?.id && (!sided || m.side === ref.side),
            )
            .map((m) => ({ at: m.at, value: m.value })),
        });
        continue;
      }
      const exercise = exercisesById.get(ref.exerciseId);
      result.push({
        key,
        points: exercise
          ? historySeries(
              exercise.type,
              await loadPerformances(db, exercise.id),
              ref.metric,
              { e1rmRepCap: settings.e1rm_rep_cap },
            ).map((p) => ({ at: p.at, value: p.value }))
          : [],
      });
    }
    return result;
  },
);
