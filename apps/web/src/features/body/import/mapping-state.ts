import { type MetricItem, newId } from "@workout-logger/core";
import {
  type ColumnRole,
  type DateFormat,
  FILE_UNITS,
  type FileUnit,
  fittingDateFormats,
  type ImportMapping,
  type ImportMetric,
  type ImportTable,
  mappingProblem,
  parseLabel,
  suggestMapping,
  suggestTarget,
  type ValueTarget,
} from "@workout-logger/core/import";
import {
  draftOf,
  fieldsOf,
  type MetricDraft,
  unitOf,
} from "../metric-form.tsx";

/** A metric the import would create, edited on the import screen. */
export interface NewMetric {
  id: string;
  draft: MetricDraft;
}

/** What the user has chosen for a file; `resolveImport` fills in the rest. */
export interface ImportChoices {
  columns: ColumnRole[];
  /** Long shape: the targets chosen for texts of the name column. */
  names: Record<string, ValueTarget>;
  /** Null until the user picks between day-first and month-first. */
  dateFormat: DateFormat | null;
  newMetrics: NewMetric[];
}

export function importMetric(metric: MetricItem): ImportMetric {
  return {
    id: metric.id,
    name: metric.name,
    unit: metric.unit,
    sided: metric.sided,
    builtinKey: metric.builtinKey,
  };
}

function draftMetric({ id, draft }: NewMetric): ImportMetric {
  return {
    id,
    name: draft.name.trim(),
    unit: unitOf(draft) ?? "",
    sided: draft.sided,
    builtinKey: null,
  };
}

export function initialChoices(
  table: ImportTable,
  metrics: readonly ImportMetric[],
): ImportChoices {
  const { mapping } = suggestMapping(table, metrics);
  return {
    columns: mapping.columns,
    names: mapping.names,
    dateFormat: null,
    newMetrics: [],
  };
}

/** The file units a metric's values can be converted from. */
export function fileUnitsOf(metric: ImportMetric): readonly FileUnit[] {
  return FILE_UNITS[metric.unit as keyof typeof FILE_UNITS] ?? [];
}

const NO_TARGET: ValueTarget = { metricId: null, side: null, fileUnit: null };

export interface ResolvedImport {
  mapping: ImportMapping;
  /** Existing metrics, then the new ones. */
  metrics: ImportMetric[];
  /** The notations the date column fits. */
  dateFormats: DateFormat[];
  /** The first date of the file, to show how an order reads it. */
  dateSample: string | null;
  /** Long shape: the distinct texts of the name column, in file order. */
  nameTexts: string[];
  /** The new metrics a target points to. */
  usedNew: NewMetric[];
  problem: "date" | "values" | "newMetric" | null;
}

/** The mapping the choices mean for `table`, ready for `planImport`. */
export function resolveImport(
  table: ImportTable,
  existing: readonly ImportMetric[],
  choices: ImportChoices,
): ResolvedImport {
  const metrics = [...existing, ...choices.newMetrics.map(draftMetric)];
  const byId = new Map(metrics.map((m) => [m.id, m]));
  // A target outlives changes to what it points at: the metric may be gone,
  // have lost its sides, or have another unit than the file unit was for.
  const clean = (target: ValueTarget): ValueTarget => {
    const metric = target.metricId ? byId.get(target.metricId) : undefined;
    if (!metric) return NO_TARGET;
    return {
      metricId: metric.id,
      side: metric.sided ? target.side : null,
      fileUnit:
        target.fileUnit && fileUnitsOf(metric).includes(target.fileUnit)
          ? target.fileUnit
          : null,
    };
  };
  const column = (i: number) => table.rows.map((r) => r.cells[i] ?? "");
  const columns = choices.columns.map(
    (role): ColumnRole =>
      role.kind === "metric" ? { kind: "metric", ...clean(role) } : role,
  );

  const date = columns.findIndex((c) => c.kind === "date");
  const dates = date < 0 ? [] : column(date);
  const dateFormats = fittingDateFormats(dates);
  const dateFormat =
    choices.dateFormat && dateFormats.includes(choices.dateFormat)
      ? choices.dateFormat
      : (dateFormats[0] ?? "iso");

  const name = columns.findIndex((c) => c.kind === "name");
  const nameTexts =
    name < 0 ? [] : [...new Set(column(name))].filter((text) => text !== "");
  const names = Object.fromEntries(
    nameTexts.map((text) => [
      text,
      clean(choices.names[text] ?? suggestTarget(text, existing)),
    ]),
  );

  const mapping = { columns, dateFormat, names };
  const targets =
    name < 0
      ? columns.filter((c) => c.kind === "metric")
      : Object.values(names);
  const used = new Set(targets.map((t) => t.metricId));
  const usedNew = choices.newMetrics.filter((m) => used.has(m.id));
  return {
    mapping,
    metrics,
    dateFormats,
    dateSample: dates.find((text) => text !== "") ?? null,
    nameTexts,
    usedNew,
    problem:
      mappingProblem(mapping) ??
      (usedNew.some((m) => fieldsOf(m.draft) === null) ? "newMetric" : null),
  };
}

const ONE_COLUMN = new Set(["date", "time", "note", "name", "value", "side"]);

/** Gives a column a role; a role only one column can have leaves the other. */
export function withColumn(
  choices: ImportChoices,
  index: number,
  role: ColumnRole,
): ImportChoices {
  return {
    ...choices,
    columns: choices.columns.map((old, i) => {
      if (i === index) return role;
      return ONE_COLUMN.has(role.kind) && old.kind === role.kind
        ? { kind: "skip" }
        : old;
    }),
  };
}

function draftKind(unit: string | null): Partial<MetricDraft> {
  const text = (unit ?? "").trim().toLowerCase();
  if (text === "") return { kind: "none" };
  if (/^(kg|lbs?|pounds?)$/.test(text)) return { kind: "kg" };
  if (/^(cm|in|inch|inches|")$/.test(text)) return { kind: "cm" };
  if (text === "%") return { kind: "%" };
  return { kind: "other", custom: (unit ?? "").trim().slice(0, 12) };
}

/**
 * A new metric named after a header or a text of the name column, with the
 * unit and side the label states, and the target that points to it.
 */
export function newMetricFor(label: string): {
  metric: NewMetric;
  target: ValueTarget;
} {
  const parsed = parseLabel(label);
  const metric: NewMetric = {
    id: newId(),
    draft: {
      ...draftOf(),
      name: parsed.name,
      ...draftKind(parsed.unit),
      sided: parsed.side !== null,
    },
  };
  const suggested = suggestTarget(label, [draftMetric(metric)]);
  return {
    metric,
    target: { ...suggested, metricId: metric.id, side: parsed.side },
  };
}
