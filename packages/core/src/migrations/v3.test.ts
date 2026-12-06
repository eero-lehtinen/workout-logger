import { describe, expect, it } from "vitest";
import { migrateFixture } from "../testing.ts";
import { upgradeRow } from "./upgrade.ts";

const HLC = "001700000000000-00000-aaaaaaaaaaaa";
const metric = {
  name: "Upper arm",
  unit: "cm",
  builtin_key: null,
  position: "a0",
  archived: 0,
};
const measurement = {
  metric_id: "m1",
  measured_at: 1_760_000_000_000,
  value: 30,
  source: "manual",
  external_id: null,
  note: "",
};

describe("v3: sided metrics and chart views", () => {
  it("makes v2 metrics unsided and their measurements sideless", () => {
    expect(upgradeRow({ table: "metric", id: "m1", data: metric }, 2)).toEqual([
      { table: "metric", id: "m1", data: { ...metric, sided: 0 } },
    ]);
    expect(
      upgradeRow({ table: "measurement", id: "x1", data: measurement }, 2),
    ).toEqual([
      { table: "measurement", id: "x1", data: { ...measurement, side: null } },
    ]);
  });

  it("upgrades v1 rows through the whole chain", () => {
    expect(upgradeRow({ table: "metric", id: "m1", data: metric }, 1)).toEqual([
      { table: "metric", id: "m1", data: { ...metric, sided: 0 } },
    ]);
    const routine = { name: "Upper/Lower", position: "a0", archived: 0 };
    expect(
      upgradeRow({ table: "routine", id: "r1", data: routine }, 1),
    ).toEqual([
      { table: "routine", id: "r1", data: { ...routine, description: "" } },
    ]);
  });

  it("migrates a v2 database like the row upgrade, keeping HLCs and tombstones", async () => {
    const { migrated, expected } = await migrateFixture({
      fromVersion: 2,
      rows: [
        { table: "metric", id: "m1", hlc: HLC, data: metric },
        { table: "metric", id: "m2", hlc: HLC, deleted: 1, data: metric },
        { table: "measurement", id: "x1", hlc: HLC, data: measurement },
        {
          table: "measurement",
          id: "x2",
          hlc: HLC,
          deleted: 1,
          data: { ...measurement, source: "import", external_id: "e" },
        },
      ],
    });
    expect(migrated).toEqual(expected);
    expect(migrated.metric).toEqual([
      { id: "m1", hlc: HLC, deleted: 0, ...metric, sided: 0 },
      { id: "m2", hlc: HLC, deleted: 1, ...metric, sided: 0 },
    ]);
    expect(migrated.measurement?.map((m) => m.side)).toEqual([null, null]);
    expect(migrated.chart_view).toEqual([]);
  });
});
