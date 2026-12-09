import { describe, expect, it } from "vitest";
import { migrateFixture } from "../testing.ts";
import { upgradeRow } from "./upgrade.ts";

const HLC = "001700000000000-00000-aaaaaaaaaaaa";
const view = {
  name: "Cut",
  position: "a0",
  mode: "overlay",
  series_json: "[]",
};

describe("v4: scaled chart mode", () => {
  it("keeps v3 chart views unchanged", () => {
    expect(
      upgradeRow({ table: "chart_view", id: "v1", data: view }, 3),
    ).toEqual([{ table: "chart_view", id: "v1", data: view }]);
  });

  it("upgrades v1 rows through the whole chain", () => {
    const metric = {
      name: "Upper arm",
      unit: "cm",
      builtin_key: null,
      position: "a0",
      archived: 0,
    };
    expect(upgradeRow({ table: "metric", id: "m1", data: metric }, 1)).toEqual([
      { table: "metric", id: "m1", data: { ...metric, sided: 0 } },
    ]);
  });

  it("migrates a v3 database without changing stored rows or HLCs", async () => {
    const { migrated, expected } = await migrateFixture({
      fromVersion: 3,
      rows: [
        { table: "chart_view", id: "v1", hlc: HLC, data: view },
        { table: "chart_view", id: "v2", hlc: HLC, deleted: 1, data: view },
      ],
    });
    expect(migrated).toEqual(expected);
    expect(migrated.chart_view).toEqual([
      { id: "v1", hlc: HLC, deleted: 0, ...view },
      { id: "v2", hlc: HLC, deleted: 1, ...view },
    ]);
  });
});
