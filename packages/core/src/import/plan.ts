import { toCm, toKg } from "../domain/units.ts";
import type { StoredMeasurement } from "../queries/measurements.ts";
import type { MeasurementSide } from "../schema/tables.ts";
import { deterministicId } from "../sync/ids.ts";
import { dateInstant, parseDate, parseTime } from "./dates.ts";
import {
  type FileUnit,
  type ImportMapping,
  type ImportMetric,
  type ImportTable,
  parseSide,
  type ValueTarget,
} from "./mapping.ts";

export type RowStatus = "new" | "changed" | "unchanged";

export interface PlannedMeasurement {
  id: string;
  metricId: string;
  side: MeasurementSide | null;
  at: number;
  /** In the metric's storage unit. */
  value: number;
  note: string;
  /** The file line it came from. */
  line: number;
  status: RowStatus;
}

export type InvalidReason = "date" | "time" | "value" | "side" | "duplicate";

export interface InvalidRow {
  line: number;
  reason: InvalidReason;
  /** The cell that couldn't be read. */
  text: string;
}

export interface ImportPlan {
  rows: PlannedMeasurement[];
  invalid: InvalidRow[];
  counts: Record<RowStatus, number> & { invalid: number };
}

/**
 * The id of an imported measurement: the same metric, side, and time give
 * the same row, so importing a file again changes nothing and a corrected
 * file updates its values.
 */
export function importedMeasurementId(
  metricId: string,
  side: MeasurementSide | null,
  at: number,
): string {
  return deterministicId("import", `${metricId}:${side ?? ""}:${at}`);
}

/** A number with a decimal comma or point; spaces group thousands. */
export function parseImportNumber(text: string): number | null {
  const normalized = text
    .trim()
    .replace(/\s/g, "")
    .replace("−", "-")
    .replace(",", ".");
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(normalized)) return null;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

function toStorage(value: number, unit: FileUnit | null): number {
  if (unit === "lb") return toKg(value, "lb");
  if (unit === "in") return toCm(value, "in");
  return value;
}

const VALUE_EPSILON = 1e-9;

/**
 * The rows a file would write under `mapping`, each compared with the
 * stored row of its id; `stored` is the `storedMeasurements` of the
 * mapping's metrics. Two rows of the file for one id keep the later one.
 * Cells that are empty, and metrics the mapping doesn't import, are passed
 * over without a word; text that can't be read is reported with its line.
 */
export function planImport(
  table: ImportTable,
  mapping: ImportMapping,
  metrics: readonly ImportMetric[],
  stored: readonly StoredMeasurement[],
  tz: string,
): ImportPlan {
  const existing = new Map(stored.map((m) => [m.id, m]));
  const byId = new Map(metrics.map((m) => [m.id, m]));
  const index = (kind: string) =>
    mapping.columns.findIndex((c) => c.kind === kind);
  const dateColumn = index("date");
  const timeColumn = index("time");
  const noteColumn = index("note");
  const nameColumn = index("name");
  const valueColumn = index("value");
  const sideColumn = index("side");
  const long = nameColumn >= 0;

  const invalid: InvalidRow[] = [];
  const planned = new Map<string, PlannedMeasurement>();

  const add = (
    line: number,
    target: ValueTarget,
    side: MeasurementSide | null,
    text: string,
    at: number,
    note: string | null,
  ) => {
    const metric = target.metricId ? byId.get(target.metricId) : undefined;
    if (!metric || text === "") return;
    const number = parseImportNumber(text);
    if (number === null) {
      invalid.push({ line, reason: "value", text });
      return;
    }
    const rowSide = metric.sided ? side : null;
    const id = importedMeasurementId(metric.id, rowSide, at);
    const before = planned.get(id);
    if (before) {
      invalid.push({ line: before.line, reason: "duplicate", text: "" });
    }
    const stored = existing.get(id);
    const value = toStorage(number, target.fileUnit);
    const row = {
      id,
      metricId: metric.id,
      side: rowSide,
      at,
      value,
      // A file without a note column leaves a stored note alone.
      note: note ?? stored?.note ?? "",
      line,
    };
    const same =
      stored !== undefined &&
      !stored.deleted &&
      stored.metricId === row.metricId &&
      stored.side === row.side &&
      stored.at === row.at &&
      stored.note === row.note &&
      Math.abs(stored.value - row.value) < VALUE_EPSILON;
    planned.set(id, {
      ...row,
      status:
        stored === undefined || stored.deleted
          ? "new"
          : same
            ? "unchanged"
            : "changed",
    });
  };

  for (const { line, cells } of table.rows) {
    const cell = (i: number) => (i >= 0 ? (cells[i] ?? "") : "");
    const date = parseDate(cell(dateColumn), mapping.dateFormat);
    if (!date) {
      invalid.push({ line, reason: "date", text: cell(dateColumn) });
      continue;
    }
    const timeText = cell(timeColumn);
    const time = timeText === "" ? null : parseTime(timeText);
    if (timeText !== "" && !time) {
      invalid.push({ line, reason: "time", text: timeText });
      continue;
    }
    const at = dateInstant(date, time, tz);
    const note = noteColumn >= 0 ? cell(noteColumn) : null;

    if (long) {
      const target = mapping.names[cell(nameColumn)];
      if (!target) continue;
      const written = parseSide(cell(sideColumn));
      if (written === undefined) {
        invalid.push({ line, reason: "side", text: cell(sideColumn) });
        continue;
      }
      add(line, target, written ?? target.side, cell(valueColumn), at, note);
      continue;
    }
    for (const [i, role] of mapping.columns.entries()) {
      if (role.kind === "metric") add(line, role, role.side, cell(i), at, note);
    }
  }

  const rows = [...planned.values()].sort((a, b) => a.line - b.line);
  const counts = { new: 0, changed: 0, unchanged: 0, invalid: invalid.length };
  for (const row of rows) counts[row.status]++;
  return { rows, invalid: invalid.sort((a, b) => a.line - b.line), counts };
}

/**
 * Whether a mapping can be planned: one date column, and either the long
 * shape's name and value columns or a column that goes to a metric.
 */
export function mappingProblem(
  mapping: ImportMapping,
): "date" | "values" | null {
  const count = (kind: string) =>
    mapping.columns.filter((c) => c.kind === kind).length;
  if (count("date") !== 1) return "date";
  const long = count("name") === 1 && count("value") === 1;
  const targets = long
    ? Object.values(mapping.names)
    : mapping.columns.filter((c) => c.kind === "metric");
  return targets.some((t) => t.metricId !== null) ? null : "values";
}
