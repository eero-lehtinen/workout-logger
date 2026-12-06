import type { HealthType } from "./settings.ts";
import {
  type DeterministicRow,
  writeDeterministic,
} from "./store/deterministic.ts";
import type { Store } from "./store/store.ts";
import { deterministicHlc, PSEUDO_NODES, parseHlc } from "./sync/hlc.ts";
import { deterministicId } from "./sync/ids.ts";

/** The built-in metric each Health Connect type is imported into. */
export const HEALTH_METRIC_KEYS: Record<HealthType, string> = {
  weight: "body_weight",
  body_fat: "body_fat",
  lean_body_mass: "lean_body_mass",
};

/** The id `packages/exercises` seeds the type's metric with. */
export function healthMetricId(type: HealthType): string {
  return deterministicId("builtin", `metric:${HEALTH_METRIC_KEYS[type]}`);
}

/** A record as the Android plugin reads it. */
export interface HealthRecord {
  /** The record's id in this device's Health Connect store. */
  id: string;
  type: HealthType;
  /** Epoch ms. */
  time: number;
  /** In the metric's storage unit: kg or percent. */
  value: number;
  /** The package of the app that wrote it. */
  source: string;
  /** Epoch ms; moves whenever the source app rewrites the record. */
  modified: number;
}

/**
 * The measurement row of a record. Record ids differ between phones, so the
 * id comes from what the record is: its type, writing app, and time.
 */
export function healthMeasurementId(
  record: Pick<HealthRecord, "type" | "source" | "time">,
): string {
  return deterministicId(
    "healthConnect",
    `${record.type}:${record.source}:${record.time}`,
  );
}

export interface HealthImport {
  /** Records read in full, or the changed ones since the last import. */
  records: readonly HealthRecord[];
  /** Record ids Health Connect reported as deleted. */
  deletedIds?: readonly string[];
  /** The types turned on; records of others are ignored. */
  types: readonly HealthType[];
  /** Writing apps turned off: their rows are removed and not written. */
  sourcesOff: readonly string[];
}

export interface HealthImportResult {
  /** Rows written: new records, changed values, and restored sources. */
  written: number;
  /** Rows deleted: gone from Health Connect, or of a source turned off. */
  removed: number;
  /** Records by writing app, turned off or not. */
  sources: Record<string, number>;
}

interface LocalRow {
  id: string;
  value: number;
  external_id: string | null;
  deleted: number;
  hlc: string;
}

const NODE = PSEUDO_NODES.healthConnect;
const CHUNK = 500;

async function localRows(
  store: Store,
  column: "id" | "external_id",
  values: readonly string[],
): Promise<LocalRow[]> {
  const rows: LocalRow[] = [];
  for (let i = 0; i < values.length; i += CHUNK) {
    rows.push(
      ...(await store.db
        .selectFrom("measurement")
        .select(["id", "value", "external_id", "deleted", "hlc"])
        .where(column, "in", values.slice(i, i + CHUNK))
        .execute()),
    );
  }
  return rows;
}

const untouched = (row: LocalRow) => parseHlc(row.hlc).node === NODE;

/** An HLC of the import's node later than `row`'s, at `wall` or after. */
const after = (row: LocalRow, wall: number) =>
  deterministicHlc(Math.max(wall, parseHlc(row.hlc).wall + 1), NODE);

/**
 * Writes Health Connect records as measurements. See
 * docs/sync.md#deterministic-writes.
 *
 * - A record whose row holds the same value and record id is not written:
 *   source apps rewrite their records unchanged, which only moves
 *   `modified`.
 * - A row the user edited or deleted is left alone, whatever the record
 *   says.
 * - Rows of a source turned off are deleted with the import's own node, so
 *   turning the source on again brings them back.
 * - A row whose record is gone from Health Connect, or moved to another
 *   time, is deleted with an ordinary write.
 */
export async function importHealthRecords(
  store: Store,
  input: HealthImport,
): Promise<HealthImportResult> {
  const types = new Set(input.types);
  const off = new Set(input.sourcesOff);
  const records = input.records.filter(
    (r) =>
      types.has(r.type) &&
      Number.isFinite(r.value) &&
      Number.isFinite(r.time) &&
      Number.isFinite(r.modified),
  );
  const now = store.now();
  const local = new Map(
    (await localRows(store, "id", records.map(healthMeasurementId))).map(
      (row) => [row.id, row],
    ),
  );

  const sources: Record<string, number> = {};
  const writes: DeterministicRow[] = [];
  const tombstones: DeterministicRow[] = [];
  const current = new Map<string, string>();
  for (const record of records) {
    sources[record.source] = (sources[record.source] ?? 0) + 1;
    const id = healthMeasurementId(record);
    const row = local.get(id);
    const data = {
      metric_id: healthMetricId(record.type),
      measured_at: record.time,
      value: record.value,
      source: "health_connect" as const,
      note: "",
      external_id: record.id,
      side: null,
    };
    if (off.has(record.source)) {
      if (row && !row.deleted && untouched(row)) {
        tombstones.push({
          table: "measurement",
          id,
          hlc: after(row, now),
          deleted: true,
          data,
        });
      }
      continue;
    }
    current.set(record.id, id);
    if (row && !untouched(row)) continue;
    if (
      row &&
      !row.deleted &&
      row.value === record.value &&
      row.external_id === record.id
    ) {
      continue;
    }
    // A clock set ahead in the source must not put the row past the
    // server's limit for pushed changes.
    const wall = Math.min(Math.round(record.modified), now);
    writes.push({
      table: "measurement",
      id,
      hlc: row?.deleted ? after(row, wall) : deterministicHlc(wall, NODE),
      data,
    });
  }

  // Rows of records that are gone, or whose time changed: the record id
  // stays, the row id doesn't.
  const gone = new Set(input.deletedIds ?? []);
  const stale = (
    await localRows(store, "external_id", [...gone, ...current.keys()])
  ).filter(
    (row) =>
      !row.deleted &&
      untouched(row) &&
      row.external_id !== null &&
      (gone.has(row.external_id) || current.get(row.external_id) !== row.id),
  );

  const { written } = await writeDeterministic(store, writes);
  const hidden = await writeDeterministic(store, tombstones);
  if (stale.length > 0) {
    await store.write(async (w) => {
      for (const row of stale) await w.delete("measurement", row.id);
    });
  }
  return { written, removed: hidden.written + stale.length, sources };
}
