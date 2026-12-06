import type { MeasurementSide } from "../schema/tables.ts";
import { type DateFormat, fittingDateFormats } from "./dates.ts";

/** A parsed file, as `parseTable` returns it. */
export interface ImportTable {
  headers: readonly string[];
  rows: readonly { line: number; cells: readonly string[] }[];
}

/** What the import needs to know of a metric, existing or about to be made. */
export interface ImportMetric {
  id: string;
  name: string;
  /** The storage unit: values of a `kg` or `cm` metric are converted to it. */
  unit: string;
  sided: boolean;
  builtinKey: string | null;
}

/** The units a file can state a `kg` or `cm` metric's values in. */
export const FILE_UNITS = { kg: ["kg", "lb"], cm: ["cm", "in"] } as const;
export type FileUnit = "kg" | "lb" | "cm" | "in";

/** Where values go: a metric, a side of it, and the unit the file uses. */
export interface ValueTarget {
  /** Null: not imported. */
  metricId: string | null;
  side: MeasurementSide | null;
  /** Read only for a `kg` or `cm` metric; null means the storage unit. */
  fileUnit: FileUnit | null;
}

export type ColumnRole =
  | { kind: "skip" }
  | { kind: "date" }
  | { kind: "time" }
  | { kind: "note" }
  /** Long shape: the metric's name, the value, and the side of each row. */
  | { kind: "name" }
  | { kind: "value" }
  | { kind: "side" }
  /** Wide shape: a column of one metric's values. */
  | ({ kind: "metric" } & ValueTarget);

export interface ImportMapping {
  /** One per column of the file. */
  columns: ColumnRole[];
  dateFormat: DateFormat;
  /** Long shape: what each distinct text of the name column means. */
  names: Record<string, ValueTarget>;
}

export type ImportShape = "long" | "wide";

/** Long when a column names the metric of each row. */
export function importShape(mapping: ImportMapping): ImportShape {
  return mapping.columns.some((c) => c.kind === "name") ? "long" : "wide";
}

const normalize = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .replace(/[_\s]+/g, " ");

const HEADERS: Record<
  "date" | "time" | "note" | "name" | "value" | "side",
  readonly string[]
> = {
  date: [
    "date",
    "day",
    "datetime",
    "date time",
    "timestamp",
    "pvm",
    "päivä",
    "päivämäärä",
    "aika ja päivä",
  ],
  time: ["time", "aika", "kellonaika", "klo"],
  note: [
    "note",
    "notes",
    "comment",
    "comments",
    "muistiinpano",
    "muistiinpanot",
    "kommentti",
    "kommentit",
    "huomio",
  ],
  name: [
    "metric",
    "measurement",
    "name",
    "type",
    "mittari",
    "mittaus",
    "nimi",
    "tyyppi",
  ],
  value: ["value", "amount", "arvo", "tulos", "lukema"],
  side: ["side", "puoli"],
};

/** Other names files use for the built-in metrics, English and Finnish. */
const ALIASES: Record<string, readonly string[]> = {
  body_weight: ["weight", "bodyweight", "paino", "kehonpaino"],
  body_fat: [
    "body fat",
    "fat",
    "body fat percentage",
    "fat percentage",
    "rasvaprosentti",
    "rasva",
  ],
  lean_body_mass: [
    "lean mass",
    "lean body mass",
    "rasvaton massa",
    "rasvaton paino",
  ],
  neck: ["kaula"],
  shoulders: ["shoulder", "hartiat", "olkapäät"],
  chest: ["rinta", "rinnanympärys"],
  waist: ["vyötärö", "vyötärönympärys"],
  hips: ["hip", "lantio", "lantionympärys"],
  upper_arm: ["biceps", "bicep", "arm", "olkavarsi", "hauis"],
  forearm: ["kyynärvarsi"],
  thigh: ["reisi"],
  calf: ["pohje"],
};

const SIDES: Record<string, MeasurementSide> = {
  left: "left",
  l: "left",
  vasen: "left",
  v: "left",
  right: "right",
  r: "right",
  oikea: "right",
  o: "right",
};

/** A side written in a cell: `left`, `R`, `vasen`. Undefined when it is none. */
export function parseSide(text: string): MeasurementSide | null | undefined {
  const key = normalize(text);
  if (key === "") return null;
  return SIDES[key];
}

export interface Label {
  /** The text without its unit and side. */
  name: string;
  /** The unit in brackets, e.g. `kg` of "Weight (kg)". */
  unit: string | null;
  side: MeasurementSide | null;
}

/** Splits "Left Bicep (cm)" or "Olkavarsi V" into name, unit, and side. */
export function parseLabel(text: string): Label {
  let rest = text.trim();
  let unit: string | null = null;
  let side: MeasurementSide | null = null;
  const brackets = /\s*[([]([^)\]]*)[)\]]\s*$/.exec(rest);
  if (brackets) {
    const inner = normalize(brackets[1] ?? "");
    rest = rest.slice(0, brackets.index);
    if (SIDES[inner]) side = SIDES[inner];
    else unit = (brackets[1] ?? "").trim();
  }
  const words = rest.split(/[\s_]+/).filter(Boolean);
  if (side === null && words.length > 1) {
    const first = SIDES[(words[0] as string).toLowerCase()];
    const last = SIDES[(words.at(-1) as string).toLowerCase()];
    // A single letter counts only at the end: "L" opens too many words.
    if (first && (words[0] as string).length > 1) {
      side = first;
      words.shift();
    } else if (last) {
      side = last;
      words.pop();
    }
  }
  return { name: words.join(" "), unit, side };
}

/** The metric a label means: by name, then by a built-in's other names. */
export function matchMetric(
  name: string,
  metrics: readonly ImportMetric[],
): ImportMetric | undefined {
  const key = normalize(name);
  if (key === "") return undefined;
  return (
    metrics.find((m) => normalize(m.name) === key) ??
    metrics.find(
      (m) => m.builtinKey !== null && ALIASES[m.builtinKey]?.includes(key),
    )
  );
}

function fileUnit(
  metric: ImportMetric,
  written: string | null,
): FileUnit | null {
  const options: readonly string[] | undefined =
    FILE_UNITS[metric.unit as keyof typeof FILE_UNITS];
  if (!options) return null;
  const unit = normalize(written ?? "").replace(/s$/, "");
  const known = { lbs: "lb", pound: "lb", inch: "in", inche: "in", '"': "in" }[
    unit
  ];
  const found = options.find((o) => o === (known ?? unit));
  return (found ?? metric.unit) as FileUnit;
}

/** The target a label suggests; not imported when no metric matches. */
export function suggestTarget(
  text: string,
  metrics: readonly ImportMetric[],
): ValueTarget {
  const label = parseLabel(text);
  const metric = matchMetric(label.name, metrics);
  if (!metric) return { metricId: null, side: null, fileUnit: null };
  return {
    metricId: metric.id,
    side: metric.sided ? label.side : null,
    fileUnit: fileUnit(metric, label.unit),
  };
}

export interface MappingSuggestion {
  mapping: ImportMapping;
  /**
   * The date notations the date column fits. None: no column reads as dates.
   * Two: day-first or month-first is the user's call; `mapping.dateFormat`
   * holds the first.
   */
  dateFormats: DateFormat[];
}

/**
 * A first mapping from the header row: date, time, and note columns by
 * their names, then either the long shape's name and value columns or one
 * metric per remaining column.
 */
export function suggestMapping(
  table: ImportTable,
  metrics: readonly ImportMetric[],
): MappingSuggestion {
  const keys = table.headers.map(normalize);
  const column = (i: number) => table.rows.map((r) => r.cells[i] ?? "");
  const find = (role: keyof typeof HEADERS, taken: ReadonlySet<number>) =>
    keys.findIndex((k, i) => !taken.has(i) && HEADERS[role].includes(k));

  const taken = new Set<number>();
  const roles = new Map<number, ColumnRole>();
  const take = (index: number, role: ColumnRole) => {
    if (index < 0) return;
    taken.add(index);
    roles.set(index, role);
  };

  // The date column: by its header, else the first column that reads as dates.
  let date = find("date", taken);
  if (date < 0) {
    date = keys.findIndex((_, i) => fittingDateFormats(column(i)).length > 0);
  }
  take(date, { kind: "date" });
  take(find("time", taken), { kind: "time" });
  take(find("note", taken), { kind: "note" });

  const name = find("name", taken);
  const value = find("value", taken);
  const names: Record<string, ValueTarget> = {};
  if (name >= 0 && value >= 0) {
    take(name, { kind: "name" });
    take(value, { kind: "value" });
    take(find("side", taken), { kind: "side" });
    for (const text of new Set(column(name))) {
      if (text !== "") names[text] = suggestTarget(text, metrics);
    }
  }
  const long = name >= 0 && value >= 0;
  const columns = table.headers.map((header, i): ColumnRole => {
    const role = roles.get(i);
    if (role) return role;
    if (long) return { kind: "skip" };
    return { kind: "metric", ...suggestTarget(header, metrics) };
  });
  const dateFormats = date < 0 ? [] : fittingDateFormats(column(date));
  return {
    mapping: { columns, dateFormat: dateFormats[0] ?? "iso", names },
    dateFormats,
  };
}
