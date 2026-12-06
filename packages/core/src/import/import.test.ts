import { describe, expect, it } from "vitest";
import { runCommand, runQuery } from "../api.ts";
import { openTestStore } from "../testing.ts";
import {
  dateInstant,
  fittingDateFormats,
  parseDate,
  parseTime,
} from "./dates.ts";
import {
  type ImportMetric,
  parseLabel,
  parseSide,
  suggestMapping,
} from "./mapping.ts";
import { IMPORT_ROW_LIMIT, ImportParseError, parseTable } from "./parse.ts";
import {
  importedMeasurementId,
  mappingProblem,
  parseImportNumber,
  planImport,
} from "./plan.ts";

const TZ = "Europe/Helsinki";

const METRICS: ImportMetric[] = [
  {
    id: "w",
    name: "Body weight",
    unit: "kg",
    sided: false,
    builtinKey: "body_weight",
  },
  {
    id: "f",
    name: "Body fat",
    unit: "%",
    sided: false,
    builtinKey: "body_fat",
  },
  {
    id: "a",
    name: "Upper arm",
    unit: "cm",
    sided: true,
    builtinKey: "upper_arm",
  },
  { id: "v", name: "Waist", unit: "cm", sided: false, builtinKey: "waist" },
  { id: "s", name: "Sleep", unit: "h", sided: false, builtinKey: null },
];

const at = (iso: string) =>
  Temporal.PlainDateTime.from(iso).toZonedDateTime(TZ).epochMilliseconds;

function plan(text: string, stored: Parameters<typeof planImport>[3] = []) {
  const table = parseTable(text);
  const { mapping, dateFormats } = suggestMapping(table, METRICS);
  return {
    table,
    mapping,
    dateFormats,
    plan: planImport(table, mapping, METRICS, stored, TZ),
  };
}

describe("parseTable", () => {
  it("detects the delimiter and trims cells", () => {
    for (const d of [",", ";", "\t", "|"]) {
      const table = parseTable(
        [
          `date${d} weight `,
          `2026-01-02${d}80.5`,
          "",
          `2026-01-03${d}80.1`,
        ].join("\r\n"),
      );
      expect(table.delimiter).toBe(d);
      expect(table.headers).toEqual(["date", "weight"]);
      expect(table.rows).toEqual([
        { line: 2, cells: ["2026-01-02", "80.5"] },
        { line: 4, cells: ["2026-01-03", "80.1"] },
      ]);
    }
  });

  it("reads quoted cells, a BOM, and short rows", () => {
    const table = parseTable(
      '﻿Date,"Weight (kg)",Comments\n"2026-01-02 07:30:00",80.5,"a, b"\n2026-01-03,80.1\n',
    );
    expect(table.headers).toEqual(["Date", "Weight (kg)", "Comments"]);
    expect(table.rows[0]?.cells).toEqual([
      "2026-01-02 07:30:00",
      "80.5",
      "a, b",
    ]);
    expect(table.rows[1]?.cells).toEqual(["2026-01-03", "80.1", ""]);
  });

  it("refuses empty, header-only, broken, and oversized text", () => {
    const reason = (text: string) => {
      try {
        parseTable(text);
      } catch (error) {
        return error instanceof ImportParseError ? error.reason : error;
      }
      return "parsed";
    };
    expect(reason("  \n ")).toBe("empty");
    expect(reason("date,weight\n")).toBe("noRows");
    expect(reason('date,weight\n2026-01-02,"80')).toBe("unreadable");
    const rows = Array.from(
      { length: IMPORT_ROW_LIMIT + 1 },
      () => "2026-01-02,80",
    );
    expect(reason(["date,weight", ...rows].join("\n"))).toBe("tooManyRows");
    expect(reason(["date,weight", ...rows.slice(1)].join("\n"))).toBe("parsed");
  });
});

describe("dates", () => {
  it("reads the three notations, with and without a time", () => {
    expect(parseDate("2026-03-18", "iso")).toMatchObject({
      year: 2026,
      month: 3,
      day: 18,
      time: null,
    });
    expect(parseDate("2026-03-18 07:05:09", "iso")?.time).toEqual({
      hour: 7,
      minute: 5,
      second: 9,
    });
    expect(parseDate("2026-03-18T07:05", "iso")?.time).toEqual({
      hour: 7,
      minute: 5,
      second: 0,
    });
    expect(parseDate("18.3.2026", "dmy")).toMatchObject({ month: 3, day: 18 });
    expect(parseDate("18.3.2026 klo 7.05", "dmy")?.time).toEqual({
      hour: 7,
      minute: 5,
      second: 0,
    });
    expect(parseDate("3/18/2026 7:05 PM", "mdy")).toMatchObject({
      month: 3,
      day: 18,
      time: { hour: 19, minute: 5, second: 0 },
    });
    expect(parseDate("18/3/2026", "dmy")).toMatchObject({ month: 3, day: 18 });
  });

  it("rejects dates that don't exist and notations that don't fit", () => {
    expect(parseDate("2026-02-30", "iso")).toBeNull();
    expect(parseDate("31.4.2026", "dmy")).toBeNull();
    expect(parseDate("18/3/2026", "mdy")).toBeNull();
    expect(parseDate("18.3.2026", "mdy")).toBeNull();
    expect(parseDate("2026-03-18 25:00", "iso")).toBeNull();
    expect(parseDate("yesterday", "iso")).toBeNull();
  });

  it("tells when day-first and month-first both fit", () => {
    expect(fittingDateFormats(["2026-03-04", ""])).toEqual(["iso"]);
    expect(fittingDateFormats(["3/4/2026", "5/6/2026"])).toEqual([
      "dmy",
      "mdy",
    ]);
    expect(fittingDateFormats(["3/4/2026", "25/6/2026"])).toEqual(["dmy"]);
    expect(fittingDateFormats(["3/4/2026", "6/25/2026"])).toEqual(["mdy"]);
    expect(fittingDateFormats(["3.4.2026"])).toEqual(["dmy"]);
    expect(fittingDateFormats(["soon"])).toEqual([]);
    expect(fittingDateFormats(["3.4.2026", "5.4.2026", "soon"])).toEqual([
      "dmy",
    ]);
    expect(fittingDateFormats(["3/4/2026", "soon", "n/a"])).toEqual([]);
    expect(fittingDateFormats([""])).toEqual([]);
  });

  it("places a date at noon, a time in the zone, and an offset as written", () => {
    const date = (text: string) => parseDate(text, "iso");
    const noon = date("2026-03-18");
    const morning = date("2026-07-01 07:30");
    const offset = date("2026-03-18T07:30:00+00:00");
    if (!noon || !morning || !offset) throw new Error("unparsed");
    expect(dateInstant(noon, null, TZ)).toBe(at("2026-03-18T12:00"));
    expect(dateInstant(morning, null, TZ)).toBe(at("2026-07-01T07:30"));
    expect(dateInstant(noon, parseTime("6.15"), TZ)).toBe(
      at("2026-03-18T06:15"),
    );
    expect(dateInstant(offset, null, TZ)).toBe(Date.UTC(2026, 2, 18, 7, 30));
  });
});

describe("labels", () => {
  it("splits a header into name, unit, and side", () => {
    expect(parseLabel("Weight (kg)")).toEqual({
      name: "Weight",
      unit: "kg",
      side: null,
    });
    expect(parseLabel("Left Bicep")).toEqual({
      name: "Bicep",
      unit: null,
      side: "left",
    });
    expect(parseLabel("Olkavarsi O (cm)")).toEqual({
      name: "Olkavarsi",
      unit: "cm",
      side: "right",
    });
    expect(parseLabel("upper_arm_r")).toEqual({
      name: "upper arm",
      unit: null,
      side: "right",
    });
    expect(parseLabel("Lean mass")).toEqual({
      name: "Lean mass",
      unit: null,
      side: null,
    });
    expect(parseLabel("Calf (left)")).toEqual({
      name: "Calf",
      unit: null,
      side: "left",
    });
  });

  it("reads sides and numbers", () => {
    expect(parseSide("Vasen")).toBe("left");
    expect(parseSide(" R ")).toBe("right");
    expect(parseSide("")).toBeNull();
    expect(parseSide("both")).toBeUndefined();
    expect(parseImportNumber("80,5")).toBe(80.5);
    expect(parseImportNumber(" 1 080.25 ")).toBe(1080.25);
    expect(parseImportNumber("−2")).toBe(-2);
    expect(parseImportNumber("80 kg")).toBeNull();
    expect(parseImportNumber("1,080.5")).toBeNull();
  });
});

describe("planImport", () => {
  it("reads a long file with sides, units by metric, and notes", () => {
    const { mapping, plan: result } = plan(
      [
        "date,time,metric,side,value,note",
        "2026-03-01,07:30,Weight,,80.5,after breakfast",
        "2026-03-01,,Biceps,left,36.5,",
        "2026-03-01,,Biceps,R,37,",
        "2026-03-01,,Mood,,4,",
        "2026-03-02,,Sleep,,7.5,",
      ].join("\n"),
    );
    expect(mapping.columns.map((c) => c.kind)).toEqual([
      "date",
      "time",
      "name",
      "side",
      "value",
      "note",
    ]);
    expect(mapping.names.Mood?.metricId).toBeNull();
    expect(result.counts).toEqual({
      new: 4,
      changed: 0,
      unchanged: 0,
      invalid: 0,
    });
    expect(
      result.rows.map((r) => [r.metricId, r.side, r.at, r.value, r.note]),
    ).toEqual([
      ["w", null, at("2026-03-01T07:30"), 80.5, "after breakfast"],
      ["a", "left", at("2026-03-01T12:00"), 36.5, ""],
      ["a", "right", at("2026-03-01T12:00"), 37, ""],
      ["s", null, at("2026-03-02T12:00"), 7.5, ""],
    ]);
  });

  it("reads a wide file, a column per metric or side, in the file's units", () => {
    const { mapping, plan: result } = plan(
      [
        "Date\tWeight (lb)\tLeft Bicep (in)\tRight Bicep (in)\tWaist\tShoe",
        "3/14/2026\t180\t14\t14.5\t85\t44",
        "3/15/2026\t\t\t\t84.5\t",
      ].join("\n"),
    );
    expect(mapping.dateFormat).toBe("mdy");
    expect(mapping.columns).toEqual([
      { kind: "date" },
      { kind: "metric", metricId: "w", side: null, fileUnit: "lb" },
      { kind: "metric", metricId: "a", side: "left", fileUnit: "in" },
      { kind: "metric", metricId: "a", side: "right", fileUnit: "in" },
      { kind: "metric", metricId: "v", side: null, fileUnit: "cm" },
      { kind: "metric", metricId: null, side: null, fileUnit: null },
    ]);
    expect(result.counts.new).toBe(5);
    const value = (metricId: string, side: string | null) =>
      result.rows.find((r) => r.metricId === metricId && r.side === side)
        ?.value;
    expect(value("w", null)).toBeCloseTo(81.6466, 3);
    expect(value("a", "left")).toBeCloseTo(35.56, 6);
    expect(value("a", "right")).toBeCloseTo(36.83, 6);
    expect(
      result.rows.filter((r) => r.metricId === "v").map((r) => r.value),
    ).toEqual([85, 84.5]);
  });

  it("reads a Finnish file: semicolons, decimal commas, day-first dates", () => {
    const {
      mapping,
      dateFormats,
      plan: result,
    } = plan(
      [
        "Päivämäärä;Kellonaika;Paino;Rasvaprosentti;Vyötärö;Olkavarsi V;Muistiinpano",
        "1.3.2026;7.05;80,5;18,2;85;36,5;aamulla",
        "14.3.2026;;80,1;;84,5;;",
      ].join("\n"),
    );
    expect(dateFormats).toEqual(["dmy"]);
    expect(mapping.columns.map((c) => c.kind)).toEqual([
      "date",
      "time",
      "metric",
      "metric",
      "metric",
      "metric",
      "note",
    ]);
    expect(result.counts).toEqual({
      new: 6,
      changed: 0,
      unchanged: 0,
      invalid: 0,
    });
    expect(result.rows[0]).toMatchObject({
      metricId: "w",
      at: at("2026-03-01T07:05"),
      value: 80.5,
      note: "aamulla",
    });
    expect(result.rows[3]).toMatchObject({
      metricId: "a",
      side: "left",
      value: 36.5,
    });
  });

  it("reads a scale app's export: a quoted date with a time, empty columns", () => {
    const { mapping, plan: result } = plan(
      [
        'Date,"Weight (kg)","Fat mass (kg)","Bone mass (kg)","Muscle mass (kg)","Hydration (kg)",Comments',
        '"2026-03-02 07:14:09",80.42,,,,,',
        '"2026-03-01 07:02:51",80.61,14.6,,,,',
      ].join("\n"),
    );
    expect(mapping.columns[0]).toEqual({ kind: "date" });
    expect(mapping.columns[1]).toEqual({
      kind: "metric",
      metricId: "w",
      side: null,
      fileUnit: "kg",
    });
    // Fat mass in kg is not the body fat percentage: left for the user to map.
    expect(mapping.columns[2]).toMatchObject({
      kind: "metric",
      metricId: null,
    });
    expect(mapping.columns[6]).toEqual({ kind: "note" });
    expect(result.rows.map((r) => [r.at, r.value])).toEqual([
      [at("2026-03-02T07:14:09"), 80.42],
      [at("2026-03-01T07:02:51"), 80.61],
    ]);
  });

  it("reports what it can't read with the line, and keeps the rest", () => {
    const { plan: result } = plan(
      [
        "date,time,metric,side,value",
        "2026-03-01,,Weight,,80.5",
        "2026-02-30,,Weight,,80",
        "2026-03-02,25:00,Weight,,80",
        "2026-03-03,,Weight,,eighty",
        "2026-03-04,,Biceps,both,36",
        "2026-03-05,,Weight,,",
        "2026-03-01,,Weight,,80.7",
      ].join("\n"),
    );
    expect(result.invalid).toEqual([
      { line: 2, reason: "duplicate", text: "" },
      { line: 3, reason: "date", text: "2026-02-30" },
      { line: 4, reason: "time", text: "25:00" },
      { line: 5, reason: "value", text: "eighty" },
      { line: 6, reason: "side", text: "both" },
    ]);
    expect(result.rows).toEqual([
      expect.objectContaining({ line: 8, value: 80.7 }),
    ]);
  });

  it("says when a mapping can't be planned", () => {
    const { mapping } = plan("date,weight\n2026-03-01,80");
    expect(mappingProblem(mapping)).toBeNull();
    expect(
      mappingProblem({
        ...mapping,
        columns: [{ kind: "skip" }, mapping.columns[1] ?? { kind: "skip" }],
      }),
    ).toBe("date");
    expect(
      mappingProblem({
        ...mapping,
        columns: [{ kind: "date" }, { kind: "skip" }],
      }),
    ).toBe("values");
  });
});

describe("importMeasurements", () => {
  const FILE = [
    "date,weight,note",
    "2026-03-01,80.5,first",
    "2026-03-02,80.1,",
  ].join("\n");

  async function setup() {
    const store = await openTestStore({ now: () => Date.UTC(2026, 3, 1) });
    const weight = (
      await runCommand(store, "createMetric", {
        name: "Body weight",
        unit: "kg",
        sided: false,
      })
    ).result;
    const metrics: ImportMetric[] = [
      {
        id: weight,
        name: "Body weight",
        unit: "kg",
        sided: false,
        builtinKey: "body_weight",
      },
    ];
    const planOf = async (text: string, extra: ImportMetric[] = []) => {
      const table = parseTable(text);
      const all = [...metrics, ...extra];
      const { mapping } = suggestMapping(table, all);
      const stored = await runQuery(store, "storedMeasurements", {
        metricIds: all.map((m) => m.id),
      });
      return planImport(table, mapping, all, stored, TZ);
    };
    const write = (plan: Awaited<ReturnType<typeof planOf>>) =>
      runCommand(store, "importMeasurements", {
        newMetrics: [],
        rows: plan.rows.filter((r) => r.status !== "unchanged"),
      });
    return { store, weight, planOf, write };
  }

  it("imports once: the same file again changes nothing, a corrected one updates", async () => {
    const { store, weight, planOf, write } = await setup();
    const first = await planOf(FILE);
    expect(first.counts).toMatchObject({ new: 2, changed: 0, unchanged: 0 });
    expect((await write(first)).result).toBe(2);

    expect((await planOf(FILE)).counts).toMatchObject({
      new: 0,
      changed: 0,
      unchanged: 2,
    });
    // A file without a note column leaves the stored note alone.
    expect(
      (await planOf("date,weight\n2026-03-01,80.5\n2026-03-02,80.1")).counts,
    ).toMatchObject({ unchanged: 2 });

    const corrected = await planOf(FILE.replace("80.1", "79.9"));
    expect(corrected.counts).toMatchObject({
      new: 0,
      changed: 1,
      unchanged: 1,
    });
    await write(corrected);
    const detail = await runQuery(store, "metricDetail", { metricId: weight });
    expect(
      detail?.measurements.map((m) => [m.value, m.source, m.note]),
    ).toEqual([
      [79.9, "import", ""],
      [80.5, "import", "first"],
    ]);
    expect(detail?.measurements[0]?.id).toBe(
      importedMeasurementId(weight, null, at("2026-03-02T12:00")),
    );
  });

  it("is undone as one step, after which the file is new again", async () => {
    const { store, weight, planOf, write } = await setup();
    const { undoTx } = await write(await planOf(FILE));
    if (undoTx === null) throw new Error("no undo");
    expect(await store.undo(undoTx)).toBe(true);
    const detail = await runQuery(store, "metricDetail", { metricId: weight });
    expect(detail?.measurements).toEqual([]);
    expect((await planOf(FILE)).counts).toMatchObject({ new: 2, unchanged: 0 });
  });

  it("makes the metrics a file needs in the same step", async () => {
    const { store, planOf } = await setup();
    const sleep: ImportMetric = {
      id: "0196f1c0-0000-7000-8000-000000000001",
      name: "Sleep",
      unit: "h",
      sided: false,
      builtinKey: null,
    };
    const plan = await planOf("date,sleep\n2026-03-01,7.5", [sleep]);
    const { undoTx } = await runCommand(store, "importMeasurements", {
      newMetrics: [sleep],
      rows: plan.rows,
    });
    const names = async () =>
      (await runQuery(store, "metrics", {})).map((m) => [
        m.name,
        m.unit,
        m.count,
      ]);
    expect(await names()).toEqual([
      ["Body weight", "kg", 0],
      ["Sleep", "h", 1],
    ]);
    if (undoTx === null) throw new Error("no undo");
    await store.undo(undoTx);
    expect(await names()).toEqual([["Body weight", "kg", 0]]);
  });

  it("brings back an archived metric that gets rows", async () => {
    const { store, weight, planOf, write } = await setup();
    await runCommand(store, "updateMetric", {
      metricId: weight,
      archived: true,
    });
    const archived = async () =>
      (await runQuery(store, "metrics", {})).map((m) => m.archived);
    expect(await archived()).toEqual([true]);
    const { undoTx } = await write(await planOf(FILE));
    expect(await archived()).toEqual([false]);
    if (undoTx === null) throw new Error("no undo");
    await store.undo(undoTx);
    expect(await archived()).toEqual([true]);
  });

  it("writes and undoes a file of the size limit", async () => {
    const { store, weight, write, planOf } = await setup();
    const day = Temporal.PlainDate.from("1970-01-01");
    const lines = Array.from(
      { length: IMPORT_ROW_LIMIT },
      (_, i) => `${day.add({ days: i }).toString()},${70 + (i % 100) / 10}`,
    );
    const plan = await planOf(["date,weight", ...lines].join("\n"));
    expect(plan.counts.new).toBe(IMPORT_ROW_LIMIT);
    const { undoTx } = await write(plan);
    if (undoTx === null) throw new Error("no undo");
    expect(await store.undo(undoTx)).toBe(true);
    const detail = await runQuery(store, "metricDetail", { metricId: weight });
    expect(detail?.measurements).toEqual([]);
  }, 60_000);
});
