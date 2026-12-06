import { describe, expect, it } from "vitest";
import { runCommand, runQuery } from "./api.ts";
import {
  type HealthImport,
  type HealthRecord,
  healthMeasurementId,
  healthMetricId,
  importHealthRecords,
  trackHealthRecords,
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
    await run({ records: [], removedIds: [first as string] });
    expect(await live()).toEqual([81, 80.8]);
  });

  it("writes the same row from every phone", async () => {
    const phones = [await setup(), await setup()];
    const data = [];
    for (const [i, phone] of phones.entries()) {
      await phone.run({
        records: RECORDS.map((r) => ({ ...r, id: `phone-${i}-${r.id}` })),
      });
      data.push(
        await phone.store.db.selectFrom("measurement").selectAll().execute(),
      );
    }
    expect(data[0]).toEqual(data[1]);
  });

  it("deletes the row of a record deleted in the source", async () => {
    const { run, live, rows } = await setup();
    await run({});
    const second = healthMeasurementId(RECORDS[1] as HealthRecord);
    expect(
      await run({ records: [], removedIds: [second, "unknown"] }),
    ).toMatchObject({ written: 0, removed: 1 });
    expect(await live()).toEqual([80.5, 79.8]);
    // An ordinary delete: a later full read doesn't bring the row back.
    const deleted = (await rows()).find((r) => r.deleted);
    expect(parseHlc(deleted?.hlc as string).node).not.toBe("hc");
    expect(await run({})).toMatchObject({ written: 0 });
  });

  it("tracks which row a record made", () => {
    const [a, b, c] = RECORDS as [HealthRecord, HealthRecord, HealthRecord];
    const first = trackHealthRecords({}, { records: [a, b, c], deleted: [] });
    expect(first.removedIds).toEqual([]);
    expect(first.map[b.id]).toBe(healthMeasurementId(b));

    const moved = { ...b, time: b.time + 1000 };
    const changes = trackHealthRecords(first.map, {
      records: [moved],
      deleted: [a.id, "unknown"],
    });
    expect(changes.removedIds).toEqual([
      healthMeasurementId(a),
      healthMeasurementId(b),
    ]);
    expect(changes.map).toEqual({
      [b.id]: healthMeasurementId(moved),
      [c.id]: healthMeasurementId(c),
    });

    // A record written again under a new id keeps its row, also when the
    // old id's deletion comes in a later read.
    const again = trackHealthRecords(first.map, {
      records: [{ ...b, id: "new" }],
      deleted: [],
    });
    expect(
      trackHealthRecords(again.map, { records: [], deleted: [b.id] })
        .removedIds,
    ).toEqual([]);
    expect(
      trackHealthRecords(first.map, {
        records: [{ ...b, id: "new" }],
        deleted: [b.id],
      }).removedIds,
    ).toEqual([]);
  });

  it("keeps a row whose record was replaced at the same time", async () => {
    const { run, live } = await setup();
    await run({});
    const replaced = record(2, 80.4, { id: "new", modified: NOW - 1000 });
    expect(
      await run({
        records: [replaced],
        removedIds: [healthMeasurementId(replaced)],
      }),
    ).toMatchObject({ written: 1, removed: 0 });
    expect(await live()).toEqual([80.5, 80.4, 79.8]);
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
    // Also rows this phone didn't read, as when another phone imported them.
    expect(await run({ records: [], sourcesOff: [SCALE] })).toMatchObject({
      removed: 3,
    });
    expect(await live()).toEqual([80.2]);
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
