import { describe, expect, it } from "vitest";
import { runCommand, runQuery } from "./api.ts";
import {
  type HealthImport,
  type HealthRecord,
  healthMeasurementId,
  healthMetricId,
  importHealthRecords,
} from "./health-connect.ts";
import { parseHlc } from "./sync/hlc.ts";
import { openTestStore } from "./testing.ts";

const NOW = Date.UTC(2026, 5, 1);
const SCALE = "com.example.scale";
const OTHER = "com.example.fitness";

const record = (
  day: number,
  value: number,
  rest: Partial<HealthRecord> = {},
): HealthRecord => ({
  id: `record-${day}`,
  type: "weight",
  time: Date.UTC(2026, 4, day, 6),
  value,
  source: SCALE,
  modified: Date.UTC(2026, 4, day, 7),
  ...rest,
});

const RECORDS = [record(1, 80.5), record(2, 80.1), record(3, 79.8)];

async function setup() {
  const store = await openTestStore({ now: () => NOW });
  const run = (input: Partial<HealthImport>) =>
    importHealthRecords(store, {
      records: RECORDS,
      types: ["weight", "body_fat", "lean_body_mass"],
      sourcesOff: [],
      ...input,
    });
  const rows = () =>
    store.db
      .selectFrom("measurement")
      .select(["id", "value", "deleted", "hlc", "source", "metric_id"])
      .orderBy("measured_at")
      .execute();
  const live = async () =>
    (await rows()).filter((r) => !r.deleted).map((r) => r.value);
  const unsynced = async () =>
    (await runQuery(store, "syncStatus", undefined)).unsynced;
  return { store, run, rows, live, unsynced };
}

describe("importHealthRecords", () => {
  it("writes each record once, with the record's time as the HLC", async () => {
    const { run, rows, unsynced } = await setup();
    expect(await run({})).toEqual({
      written: 3,
      removed: 0,
      sources: { [SCALE]: 3 },
    });
    const first = await rows();
    expect(first.map((r) => [r.value, r.source, r.metric_id])).toEqual([
      [80.5, "health_connect", healthMetricId("weight")],
      [80.1, "health_connect", healthMetricId("weight")],
      [79.8, "health_connect", healthMetricId("weight")],
    ]);
    expect(first[0]?.id).toBe(healthMeasurementId(RECORDS[0] as HealthRecord));
    expect(parseHlc(first[0]?.hlc as string)).toEqual({
      wall: Date.UTC(2026, 4, 1, 7),
      counter: 0,
      node: "hc",
    });

    const queued = await unsynced();
    expect(await run({})).toMatchObject({ written: 0, removed: 0 });
    expect(await unsynced()).toBe(queued);
  });

  it("writes nothing when the source only rewrote its records", async () => {
    const { run, rows, unsynced } = await setup();
    await run({});
    const before = await rows();
    const queued = await unsynced();
    const rewritten = RECORDS.map((r) => ({ ...r, modified: NOW - 1000 }));
    expect(await run({ records: rewritten })).toMatchObject({ written: 0 });
    expect(await rows()).toEqual(before);
    expect(await unsynced()).toBe(queued);
  });

  it("takes a value corrected in the source", async () => {
    const { run, live } = await setup();
    await run({});
    const corrected = record(2, 80.3, { modified: NOW - 1000 });
    expect(await run({ records: [corrected] })).toMatchObject({ written: 1 });
    expect(await live()).toEqual([80.5, 80.3, 79.8]);
  });

  it("leaves a row the user edited or deleted", async () => {
    const { store, run, live } = await setup();
    await run({});
    const [first, second] = RECORDS.map(healthMeasurementId);
    await runCommand(store, "updateMeasurement", {
      measurementId: first as string,
      value: 81,
    });
    await runCommand(store, "deleteMeasurement", {
      measurementId: second as string,
    });
    const changed = RECORDS.map((r) => ({
      ...r,
      value: r.value + 1,
      modified: NOW + 1000,
    }));
    expect(await run({ records: changed })).toMatchObject({ written: 1 });
    expect(await live()).toEqual([81, 80.8]);
    // Nor does a deletion in the source take the user's version away.
    await run({ records: [], deletedIds: ["record-1"] });
    expect(await live()).toEqual([81, 80.8]);
  });

  it("deletes the row of a record deleted in the source", async () => {
    const { run, live, rows } = await setup();
    await run({});
    expect(
      await run({ records: [], deletedIds: ["record-2", "unknown"] }),
    ).toMatchObject({ written: 0, removed: 1 });
    expect(await live()).toEqual([80.5, 79.8]);
    // An ordinary delete: a later full read doesn't bring the row back.
    const deleted = (await rows()).find((r) => r.deleted);
    expect(parseHlc(deleted?.hlc as string).node).not.toBe("hc");
  });

  it("moves the row of a record whose time changed", async () => {
    const { run, rows } = await setup();
    await run({});
    const moved = record(2, 80.1, {
      time: Date.UTC(2026, 4, 2, 18),
      modified: NOW - 1000,
    });
    expect(
      await run({ records: [RECORDS[0], moved, RECORDS[2]] as HealthRecord[] }),
    ).toEqual({ written: 1, removed: 1, sources: { [SCALE]: 3 } });
    const live = (await rows()).filter((r) => !r.deleted);
    expect(live.map((r) => r.id)).toEqual(
      [RECORDS[0], moved, RECORDS[2]].map((r) =>
        healthMeasurementId(r as HealthRecord),
      ),
    );
  });

  it("removes a source turned off and restores it when turned on", async () => {
    const { run, live } = await setup();
    const both = [...RECORDS, record(2, 80.2, { id: "other", source: OTHER })];
    expect(await run({ records: both })).toMatchObject({
      written: 4,
      sources: { [SCALE]: 3, [OTHER]: 1 },
    });
    expect(await run({ records: both, sourcesOff: [OTHER] })).toMatchObject({
      written: 0,
      removed: 1,
    });
    expect(await live()).toEqual([80.5, 80.1, 79.8]);
    expect(await run({ records: both, sourcesOff: [OTHER] })).toMatchObject({
      written: 0,
      removed: 0,
    });
    expect(await run({ records: both })).toMatchObject({
      written: 1,
      removed: 0,
    });
    expect(await live()).toEqual([80.5, 80.1, 80.2, 79.8]);
  });

  it("ignores types turned off and values that aren't numbers", async () => {
    const { run, live } = await setup();
    const records = [
      record(1, 80.5),
      record(1, 18.5, { id: "fat", type: "body_fat" }),
      record(2, Number.NaN),
    ];
    expect(await run({ records, types: ["weight"] })).toMatchObject({
      written: 1,
    });
    expect(await live()).toEqual([80.5]);
  });
});
