import type { DomainRow } from "./schema/tables.ts";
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

/**
 * Which record made which measurement, by record id. Kept on the device:
 * a deletion in Health Connect names only the record id, and a record
 * whose time changed keeps its id but belongs to another row.
 */
export type HealthRecordMap = Record<string, string>;

/**
 * Brings `map` up to date with a read of one type, and names the rows left
 * without a record: deleted, or moved to another time. A record missing
 * from a full read stays in the map, since a phone without history access
 * reads only a part, and only a reported deletion removes a row.
 */
export function trackHealthRecords(
  map: HealthRecordMap,
  read: { records: readonly HealthRecord[]; deleted: readonly string[] },
): { map: HealthRecordMap; removedIds: string[] } {
  const next: HealthRecordMap = { ...map };
  const left = new Set<string>();
  for (const id of read.deleted) {
    const row = next[id];
    if (row) left.add(row);
    delete next[id];
  }
  for (const record of read.records) {
    const row = healthMeasurementId(record);
    const before = next[record.id];
    if (before && before !== row) left.add(before);
    next[record.id] = row;
  }
  // A record deleted and written again at the same time has a new id and
  // the same row.
  for (const row of Object.values(next)) left.delete(row);
  return { map: next, removedIds: [...left] };
}

export interface HealthImport {
  /** Records read in full, or the changed ones since the last import. */
  records: readonly HealthRecord[];
  /**
   * Measurement ids whose records are gone from Health Connect or moved to
   * another time. The device keeps which record made which row.
   */
  removedIds?: readonly string[];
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

type LocalRow = DomainRow<"measurement"> & {
  id: string;
  deleted: number;
  hlc: string;
};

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
        .select([
          "id",
          "metric_id",
          "measured_at",
          "value",
          "source",
          "external_id",
          "note",
          "side",
          "deleted",
          "hlc",
        ])
        .where("source", "=", "health_connect")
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
 * docs/sync.md#health-connect-rows.
 *
 * - A record whose row holds the same value is not written: source apps
 *   rewrite their records unchanged, which only moves `modified`.
 * - A row the user edited or deleted is left alone, whatever the record
 *   says.
 * - Rows of a source turned off are deleted with the import's own node, so
 *   turning the source on again brings them back.
 * - A row in `removedIds` is deleted with an ordinary write, unless a
 *   record of this import is written to it.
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
  const current = new Set<string>();
  const hide = new Map<string, LocalRow>();
  for (const record of records) {
    sources[record.source] = (sources[record.source] ?? 0) + 1;
    const id = healthMeasurementId(record);
    const row = local.get(id);
    if (off.has(record.source)) {
      if (row) hide.set(id, row);
      continue;
    }
    current.add(id);
    if (row && !untouched(row)) continue;
    if (row && !row.deleted && row.value === record.value) continue;
    // A clock set ahead in the source must not put the row past the
    // server's limit for pushed changes.
    const wall = Math.min(Math.round(record.modified), now);
    writes.push({
      table: "measurement",
      id,
      hlc: row?.deleted ? after(row, wall) : deterministicHlc(wall, NODE),
      data: {
        metric_id: healthMetricId(record.type),
        measured_at: record.time,
        value: record.value,
        source: "health_connect",
        note: "",
        // The writing app, not the record id: the row must be the same
        // from every phone, and a source is turned off by this column.
        external_id: record.source,
        side: null,
      },
    });
  }

  // Every row of a source turned off, also those another phone imported.
  for (const row of await localRows(store, "external_id", [...off])) {
    hide.set(row.id, row);
  }
  const tombstones = [...hide.values()]
    .filter((row) => !row.deleted && untouched(row))
    .map(
      ({ id, hlc, deleted, ...data }): DeterministicRow => ({
        table: "measurement",
        id,
        hlc: after({ id, hlc, deleted, ...data }, now),
        deleted: true,
        data,
      }),
    );

  const { written } = await writeDeterministic(store, writes);
  const hidden = await writeDeterministic(store, tombstones);
  const gone = (
    await localRows(
      store,
      "id",
      (input.removedIds ?? []).filter((id) => !current.has(id)),
    )
  ).filter((row) => !row.deleted && untouched(row));
  if (gone.length > 0) {
    await store.write(async (w) => {
      for (const row of gone) await w.delete("measurement", row.id);
    });
  }
  return { written, removed: hidden.written + gone.length, sources };
}
