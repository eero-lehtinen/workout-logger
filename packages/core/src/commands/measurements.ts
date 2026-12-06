import { positionBetween } from "../domain/position.ts";
import { serializeViewSeries, type ViewSeries } from "../domain/series-ref.ts";
import type { ChartMode, MeasurementSide } from "../schema/tables.ts";
import { defineCommand } from "./define.ts";
import { appendPosition, liveSiblings, moveInList } from "./order.ts";

export class InvalidMeasurementError extends Error {
  constructor() {
    super("a measurement needs a finite value and time");
    this.name = "InvalidMeasurementError";
  }
}

function check(...numbers: number[]) {
  if (!numbers.every(Number.isFinite)) throw new InvalidMeasurementError();
}

export interface MeasurementEntry {
  metricId: string;
  /** Null for an unsided metric, or a value without a side. */
  side: MeasurementSide | null;
  /** In the storage unit: kg, cm, or the metric's own. */
  value: number;
  note?: string;
}

/** Several measurements taken at one time, e.g. a tape-measure session. */
export const logMeasurements = defineCommand(
  async (
    w,
    args: { at: number; values: readonly MeasurementEntry[] },
  ): Promise<string[]> => {
    const ids: string[] = [];
    for (const entry of args.values) {
      check(args.at, entry.value);
      ids.push(
        await w.insert("measurement", {
          metric_id: entry.metricId,
          measured_at: args.at,
          value: entry.value,
          source: "manual",
          note: entry.note?.trim() ?? "",
          side: entry.side,
        }),
      );
    }
    return ids;
  },
);

/** The source stays: an edited import is still an import, by its HLC the user's. */
export const updateMeasurement = defineCommand(
  async (
    w,
    args: {
      measurementId: string;
      value?: number;
      at?: number;
      note?: string;
      side?: MeasurementSide | null;
    },
  ): Promise<void> => {
    check(args.value ?? 0, args.at ?? 0);
    await w.update("measurement", args.measurementId, {
      ...(args.value !== undefined && { value: args.value }),
      ...(args.at !== undefined && { measured_at: args.at }),
      ...(args.note !== undefined && { note: args.note.trim() }),
      ...(args.side !== undefined && { side: args.side }),
    });
  },
);

export const deleteMeasurement = defineCommand(
  async (w, args: { measurementId: string }): Promise<void> => {
    await w.delete("measurement", args.measurementId);
  },
);

export interface MetricFields {
  name: string;
  /** `kg` and `cm` convert for display; anything else is shown as written. */
  unit: string;
  sided: boolean;
}

export const createMetric = defineCommand(
  async (w, args: MetricFields): Promise<string> =>
    w.insert("metric", {
      name: args.name.trim(),
      unit: args.unit.trim(),
      builtin_key: null,
      position: await appendPosition(w, "metric", null, null),
      archived: 0,
      sided: args.sided ? 1 : 0,
    }),
);

/**
 * Switching `sided` rewrites no measurement: sides stay on the values and
 * are ignored while the metric is unsided.
 *
 * The unit is set at creation and never changes: measurements store bare
 * numbers, so 80 kg would become 80 of the new unit. A check for existing
 * measurements wouldn't do, since another device can log one offline.
 */
export const updateMetric = defineCommand(
  async (
    w,
    args: { metricId: string; archived?: boolean } & Partial<
      Omit<MetricFields, "unit">
    >,
  ): Promise<void> => {
    await w.update("metric", args.metricId, {
      ...(args.name !== undefined && { name: args.name.trim() }),
      ...(args.sided !== undefined && { sided: args.sided ? 1 : 0 }),
      ...(args.archived !== undefined && { archived: args.archived ? 1 : 0 }),
    });
  },
);

export const moveMetric = defineCommand(
  async (w, args: { metricId: string; toIndex: number }): Promise<void> => {
    const siblings = await liveSiblings(w, "metric", null, null);
    await moveInList(w, "metric", siblings, args.metricId, args.toIndex);
  },
);

/** Only the metric's tombstone: queries hide its measurements. */
export const deleteMetric = defineCommand(
  async (w, args: { metricId: string }): Promise<void> => {
    await w.delete("metric", args.metricId);
  },
);

export interface ChartViewFields {
  name: string;
  mode: ChartMode;
  series: readonly ViewSeries[];
}

export const createChartView = defineCommand(
  async (
    w,
    args: { name: string } & Partial<ChartViewFields>,
  ): Promise<string> =>
    w.insert("chart_view", {
      name: args.name.trim(),
      position: await appendPosition(w, "chart_view", null, null),
      mode: args.mode ?? "stacked",
      series_json: serializeViewSeries(args.series ?? []),
    }),
);

/** `series` replaces the whole list. */
export const updateChartView = defineCommand(
  async (
    w,
    args: { viewId: string } & Partial<ChartViewFields>,
  ): Promise<void> => {
    await w.update("chart_view", args.viewId, {
      ...(args.name !== undefined && { name: args.name.trim() }),
      ...(args.mode !== undefined && { mode: args.mode }),
      ...(args.series !== undefined && {
        series_json: serializeViewSeries(args.series),
      }),
    });
  },
);

/** A copy right after the view, named by the UI. */
export const duplicateChartView = defineCommand(
  async (w, args: { viewId: string; name: string }): Promise<string> => {
    const view = await w.db
      .selectFrom("chart_view")
      .select(["position", "mode", "series_json"])
      .where("id", "=", args.viewId)
      .executeTakeFirstOrThrow();
    const siblings = await liveSiblings(w, "chart_view", null, null);
    const next = siblings.find((s) => s.position > view.position);
    return w.insert("chart_view", {
      name: args.name.trim(),
      position: positionBetween(view.position, next?.position ?? null),
      mode: view.mode,
      series_json: view.series_json,
    });
  },
);

export const moveChartView = defineCommand(
  async (w, args: { viewId: string; toIndex: number }): Promise<void> => {
    const siblings = await liveSiblings(w, "chart_view", null, null);
    await moveInList(w, "chart_view", siblings, args.viewId, args.toIndex);
  },
);

export const deleteChartView = defineCommand(
  async (w, args: { viewId: string }): Promise<void> => {
    await w.delete("chart_view", args.viewId);
  },
);
