import { describe, expect, it } from "vitest";
import { runCommand, runQuery } from "../api.ts";
import type { CommandArgs, CommandName } from "../commands/index.ts";
import { DAY_MS } from "../domain/series.ts";
import { parseViewSeries, type ViewSeries } from "../domain/series-ref.ts";
import { openTestStore } from "../testing.ts";
import type { QueryArgs, QueryName } from "./index.ts";

const T0 = Date.UTC(2026, 5, 1, 9);

async function setup() {
  let now = T0;
  const store = await openTestStore({ now: () => now });
  const run = async <N extends CommandName>(name: N, args: CommandArgs<N>) =>
    (await runCommand(store, name, args, { now, tz: "Europe/Helsinki" }))
      .result;
  const query = <N extends QueryName>(name: N, args: QueryArgs<N>) =>
    runQuery(store, name, args);
  const weight = await run("createMetric", {
    name: "Body weight",
    unit: "kg",
    sided: false,
  });
  const arm = await run("createMetric", {
    name: " Upper arm ",
    unit: "cm",
    sided: true,
  });
  return {
    store,
    run,
    query,
    weight,
    arm,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

describe("measurements", () => {
  it("logs several values in one undoable transaction", async () => {
    const { store, query, weight, arm } = await setup();
    const { result: ids, undoTx } = await runCommand(store, "logMeasurements", {
      at: T0,
      values: [
        { metricId: weight, side: null, value: 80 },
        { metricId: arm, side: "left", value: 35, note: " cold " },
        { metricId: arm, side: "right", value: 35.5 },
      ],
    });
    expect(ids).toHaveLength(3);
    const detail = await query("metricDetail", { metricId: arm });
    expect(detail?.metric).toMatchObject({ name: "Upper arm", sided: true });
    expect(detail?.measurements).toEqual([
      expect.objectContaining({ side: "right", value: 35.5, note: "" }),
      expect.objectContaining({
        side: "left",
        value: 35,
        note: "cold",
        source: "manual",
        at: T0,
      }),
    ]);

    expect(await store.undo(undoTx ?? undefined)).toBe(true);
    expect((await query("metrics", {})).map((m) => m.count)).toEqual([0, 0]);
  });

  it("rejects values that aren't numbers", async () => {
    const { run, weight } = await setup();
    await expect(
      run("logMeasurements", {
        at: T0,
        values: [{ metricId: weight, side: null, value: Number.NaN }],
      }),
    ).rejects.toThrow("finite");
  });

  it("summarizes each side that has values, and only those", async () => {
    const { run, query, weight, arm } = await setup();
    await run("logMeasurements", {
      at: T0,
      values: [
        { metricId: weight, side: null, value: 80 },
        { metricId: arm, side: "right", value: 35 },
      ],
    });
    await run("logMeasurements", {
      at: T0 + DAY_MS,
      values: [
        { metricId: weight, side: null, value: 81 },
        { metricId: arm, side: "right", value: 36 },
        { metricId: arm, side: null, value: 34 },
      ],
    });
    const [w, a] = await query("metrics", { pointsFrom: T0 + 1 });
    expect(w).toMatchObject({ count: 2, sided: false });
    expect(w?.sides).toEqual([
      {
        side: null,
        count: 2,
        latest: { at: T0 + DAY_MS, value: 81 },
        points: [{ at: T0 + DAY_MS, value: 81 }],
      },
    ]);
    expect(a?.sides.map((s) => [s.side, s.count, s.latest.value])).toEqual([
      ["right", 2, 36],
      [null, 1, 34],
    ]);

    const summary = await query("metrics", {});
    expect(summary[0]?.sides[0]?.points).toEqual([]);
    const all = await query("metrics", { pointsFrom: null });
    expect(all[0]?.sides[0]?.points).toHaveLength(2);
  });

  it("agrees with the detail on the latest of two values at one time", async () => {
    const { run, query, weight } = await setup();
    for (const value of [30, 32, 31]) {
      await run("logMeasurements", {
        at: T0,
        values: [{ metricId: weight, side: null, value }],
      });
    }
    const detail = await query("metricDetail", { metricId: weight });
    const [item] = (await query("metrics", {})).filter((m) => m.id === weight);
    expect(item?.sides[0]).toMatchObject({ count: 3 });
    expect(item?.sides[0]?.latest.value).toBe(detail?.measurements[0]?.value);
  });

  it("shows a metric switched to unsided as one series, keeping the sides", async () => {
    const { run, query, arm } = await setup();
    await run("logMeasurements", {
      at: T0,
      values: [
        { metricId: arm, side: "left", value: 35 },
        { metricId: arm, side: "right", value: 36 },
      ],
    });
    await run("updateMetric", { metricId: arm, sided: false });
    const [, a] = await query("metrics", { pointsFrom: null });
    expect(a?.sides).toHaveLength(1);
    expect(a?.sides[0]).toMatchObject({ side: null, count: 2 });
    expect(a?.sides[0]?.points).toHaveLength(2);
    const detail = await query("metricDetail", { metricId: arm });
    expect(detail?.measurements.map((m) => m.side).sort()).toEqual([
      "left",
      "right",
    ]);
  });

  it("edits and deletes a measurement", async () => {
    const { run, query, weight } = await setup();
    const [id] = await run("logMeasurements", {
      at: T0,
      values: [{ metricId: weight, side: null, value: 80 }],
    });
    await run("updateMeasurement", {
      measurementId: id as string,
      value: 79.5,
      at: T0 - DAY_MS,
      note: "morning",
    });
    expect(
      (await query("metricDetail", { metricId: weight }))?.measurements,
    ).toEqual([
      {
        id,
        at: T0 - DAY_MS,
        value: 79.5,
        side: null,
        source: "manual",
        note: "morning",
      },
    ]);
    expect(
      (await query("metricDetail", { metricId: weight, from: T0 }))
        ?.measurements,
    ).toEqual([]);
    await run("deleteMeasurement", { measurementId: id as string });
    expect((await query("metrics", {}))[0]).toMatchObject({
      count: 0,
      sides: [],
    });
  });

  it("keeps the unit a metric was created with", async () => {
    const { run, query, weight } = await setup();
    await run("updateMetric", {
      metricId: weight,
      name: "Mass",
      // A caller that gets past the types.
      ...({ unit: "lb" } as object),
    });
    const units = (await query("metrics", {})).map((m) => [m.name, m.unit]);
    expect(units[0]).toEqual(["Mass", "kg"]);
  });

  it("orders, archives, and deletes metrics; a deleted one hides its values", async () => {
    const { run, query, store, weight, arm } = await setup();
    await run("logMeasurements", {
      at: T0,
      values: [{ metricId: arm, side: "left", value: 35 }],
    });
    await run("moveMetric", { metricId: arm, toIndex: 0 });
    await run("updateMetric", { metricId: weight, archived: true });
    expect(
      (await query("metrics", {})).map((m) => [m.name, m.archived]),
    ).toEqual([
      ["Upper arm", false],
      ["Body weight", true],
    ]);

    await run("deleteMetric", { metricId: arm });
    expect((await query("metrics", {})).map((m) => m.id)).toEqual([weight]);
    expect(await query("metricDetail", { metricId: arm })).toBeNull();
    expect(
      await query("seriesPoints", {
        series: [{ kind: "metric", metricId: arm, side: "left" }],
      }),
    ).toEqual([{ key: `metric:${arm}:left`, points: [] }]);
    // Only the metric's tombstone was written.
    expect(
      await store.db
        .selectFrom("measurement")
        .select("deleted")
        .where("metric_id", "=", arm)
        .execute(),
    ).toEqual([{ deleted: 0 }]);
  });
});

describe("chart views", () => {
  async function withExercise() {
    const ctx = await setup();
    await ctx.store.db
      .insertInto("muscle")
      .values({
        id: "chest",
        hlc: "000000000000000-00000-seed",
        deleted: 0,
        name: "Chest",
        group_name: "Chest",
      })
      .execute();
    const bench = await ctx.run("createExercise", {
      name: "Barbell Bench Press",
      type: "weight_reps",
      defaultRestS: null,
      weightIncrementKg: null,
      notes: "",
      muscles: { chest: 1 },
    });
    const sessionId = await ctx.run("startSession", {
      routineId: null,
      dayId: null,
    });
    const sessionExerciseId = await ctx.run("addSessionExercise", {
      sessionId,
      exerciseId: bench,
    });
    await ctx.run("logSet", {
      sessionExerciseId,
      values: { weight_kg: 100, reps: 5, duration_s: null, distance_m: null },
    });
    await ctx.run("logSet", {
      sessionExerciseId,
      values: { weight_kg: 60, reps: 20, duration_s: null, distance_m: null },
    });
    return { ...ctx, bench };
  }

  it("saves, edits, duplicates, reorders, and deletes views", async () => {
    const { run, query, weight, arm } = await setup();
    const series: ViewSeries[] = [
      { kind: "metric", metricId: weight, side: null, smoothing: 7 },
      { kind: "metric", metricId: arm, side: "left", smoothing: 0 },
    ];
    const cut = await run("createChartView", { name: " Cut ", series });
    const arms = await run("createChartView", { name: "Arms" });
    await run("updateChartView", { viewId: arms, mode: "scaled" });
    const scaledViews = await query("chartViews", undefined as never);
    expect(scaledViews.find((v) => v.id === arms)?.mode).toBe("scaled");
    await run("updateChartView", { viewId: arms, mode: "overlay" });
    const copy = await run("duplicateChartView", {
      viewId: cut,
      name: "Cut (copy)",
    });

    let views = await query("chartViews", undefined as never);
    expect(views.map((v) => [v.name, v.mode, v.series.length])).toEqual([
      ["Cut", "stacked", 2],
      ["Cut (copy)", "stacked", 2],
      ["Arms", "overlay", 0],
    ]);
    expect(views[0]?.series[0]).toEqual({
      kind: "metric",
      metricId: weight,
      side: null,
      smoothing: 7,
      name: "Body weight",
      unit: "kg",
      sided: false,
    });

    await run("moveChartView", { viewId: arms, toIndex: 0 });
    await run("deleteChartView", { viewId: copy });
    views = await query("chartViews", undefined as never);
    expect(views.map((v) => v.name)).toEqual(["Arms", "Cut"]);
  });

  it("skips series whose metric or exercise is gone, and drops them at the next edit", async () => {
    const { run, query, store, weight, arm, bench } = await withExercise();
    const viewId = await run("createChartView", {
      name: "Mixed",
      series: [
        { kind: "metric", metricId: weight, side: null, smoothing: 0 },
        { kind: "metric", metricId: arm, side: "right", smoothing: 0 },
        { kind: "metric", metricId: "never-existed", side: null, smoothing: 0 },
        {
          kind: "exercise",
          exerciseId: bench,
          metric: "best_e1rm",
          smoothing: 0,
        },
        {
          kind: "exercise",
          exerciseId: "gone",
          metric: "best_e1rm",
          smoothing: 0,
        },
      ],
    });
    await run("deleteMetric", { metricId: arm });

    const [view] = await query("chartViews", undefined as never);
    expect(view?.series.map((s) => s.name)).toEqual([
      "Body weight",
      "Barbell Bench Press",
    ]);
    expect(view?.series[1]).toMatchObject({ exerciseType: "weight_reps" });

    await run("updateChartView", { viewId, series: view?.series ?? [] });
    const row = await store.db
      .selectFrom("chart_view")
      .select("series_json")
      .where("id", "=", viewId)
      .executeTakeFirstOrThrow();
    expect(parseViewSeries(row.series_json)).toEqual([
      { kind: "metric", metricId: weight, side: null, smoothing: 0 },
      {
        kind: "exercise",
        exerciseId: bench,
        metric: "best_e1rm",
        smoothing: 0,
      },
    ]);
  });

  it("merges the sides of a metric that is no longer sided", async () => {
    const { run, query, arm } = await setup();
    await run("createChartView", {
      name: "Arms",
      series: [
        { kind: "metric", metricId: arm, side: "left", smoothing: 0 },
        { kind: "metric", metricId: arm, side: "right", smoothing: 14 },
      ],
    });
    await run("updateMetric", { metricId: arm, sided: false });
    const [view] = await query("chartViews", undefined as never);
    expect(view?.series).toHaveLength(1);
    expect(view?.series[0]).toMatchObject({ side: null, sided: false });
  });

  it("ignores stored series it can't read and caps the count", async () => {
    expect(
      parseViewSeries(
        JSON.stringify([
          { kind: "weekly_sets", muscleId: "m" },
          { kind: "metric", metricId: "a" },
          { kind: "metric", metricId: "a", side: null, smoothing: 30 },
          { kind: "exercise", exerciseId: "e", metric: "reps_at_weight" },
          "nonsense",
        ]),
      ),
    ).toEqual([{ kind: "metric", metricId: "a", side: null, smoothing: 0 }]);
    expect(parseViewSeries("{")).toEqual([]);
    expect(parseViewSeries("{}")).toEqual([]);
    const many = Array.from({ length: 9 }, (_, i) => ({
      kind: "metric",
      metricId: `m${i}`,
    }));
    expect(parseViewSeries(JSON.stringify(many))).toHaveLength(6);
  });

  it("returns the points of metric and exercise series", async () => {
    const { run, query, weight, arm, bench } = await withExercise();
    await run("logMeasurements", {
      at: T0 + DAY_MS,
      values: [
        { metricId: weight, side: null, value: 81 },
        { metricId: arm, side: "left", value: 35 },
        { metricId: arm, side: "right", value: 36 },
      ],
    });
    await run("logMeasurements", {
      at: T0,
      values: [{ metricId: weight, side: null, value: 80 }],
    });
    const data = await query("seriesPoints", {
      series: [
        { kind: "metric", metricId: weight, side: null },
        { kind: "metric", metricId: arm, side: "right" },
        { kind: "metric", metricId: arm, side: null },
        { kind: "exercise", exerciseId: bench, metric: "best_e1rm" },
        { kind: "exercise", exerciseId: bench, metric: "top_weight" },
        { kind: "exercise", exerciseId: "gone", metric: "best_e1rm" },
      ],
    });
    expect(data.map((d) => d.points)).toEqual([
      [
        { at: T0, value: 80 },
        { at: T0 + DAY_MS, value: 81 },
      ],
      [{ at: T0 + DAY_MS, value: 36 }],
      [],
      // 20 reps is above the e1RM rep limit, so the 5-rep set counts.
      [{ at: T0, value: expect.closeTo(116.67, 2) }],
      [{ at: T0, value: 100 }],
      [],
    ]);
    expect(data[0]?.key).toBe(`metric:${weight}:`);
  });
});
