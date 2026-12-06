import { App } from "@capacitor/app";
import {
  HEALTH_TYPES,
  type HealthRecord,
  type HealthRecordMap,
  type HealthType,
  trackHealthRecords,
} from "@workout-logger/core";
import { useSyncExternalStore } from "react";
import type { DbClient } from "../db/client.ts";
import {
  type HealthAccess,
  type HealthAvailability,
  type HealthSource,
  healthConnectPlugin,
} from "./health-connect-native.ts";
import { isNative } from "./platform.ts";

/*
 * The Health Connect import (docs/architecture.md#health-connect): reads
 * the record types turned on in Settings and hands them to the database,
 * which decides what is written. Runs on app start, on resume, and from
 * Settings; never in the background.
 */

export interface HealthImportSummary {
  at: number;
  written: number;
  removed: number;
}

/** What this device remembers of its imports. Not synced. */
interface DeviceState {
  /** A changes token per type: where the next import continues from. */
  tokens: Partial<Record<HealthType, string>>;
  last: HealthImportSummary | null;
  /** Records by writing app, per type, as of the type's last full read. */
  sources: Partial<Record<HealthType, Record<string, number>>>;
  /** Which record made which measurement, per type. */
  records: Partial<Record<HealthType, HealthRecordMap>>;
  /** The types and sources of the last import, to notice a change. */
  applied: string | null;
}

const empty = (): DeviceState => ({
  tokens: {},
  last: null,
  sources: {},
  records: {},
  applied: null,
});

export interface HealthState {
  availability: HealthAvailability | "unknown";
  /** The device's Health Connect can grant history access. */
  historyFeature: boolean;
  access: HealthAccess;
  running: boolean;
  /** The last import stopped on an error. */
  failed: boolean;
  last: HealthImportSummary | null;
  /** Records by writing app. */
  sources: Record<string, number>;
}

const KEY = "health-connect";
const NO_ACCESS: HealthAccess = { types: [], history: false };

function readDevice(): DeviceState {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? "null");
    // Tokens without the record map are of no use: start over.
    if (stored && typeof stored === "object" && stored.records) {
      return { ...empty(), ...stored };
    }
  } catch {
    // Unreadable or blocked storage: the next import reads everything.
  }
  return empty();
}

function writeDevice(device: DeviceState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(device));
  } catch {
    // Without storage every import is a full read, which changes nothing.
  }
}

function totals(sources: DeviceState["sources"]): Record<string, number> {
  const all: Record<string, number> = {};
  for (const counts of Object.values(sources)) {
    for (const [source, count] of Object.entries(counts ?? {})) {
      all[source] = (all[source] ?? 0) + count;
    }
  }
  return all;
}

function initial(): HealthState {
  const device = readDevice();
  return {
    availability: "unknown",
    historyFeature: false,
    access: NO_ACCESS,
    running: false,
    failed: false,
    last: device.last,
    sources: totals(device.sources),
  };
}

let source: HealthSource | null = isNative ? healthConnectPlugin : null;
let state: HealthState = initial();
let queued: { client: DbClient; full: boolean } | null = null;
let paused = false;
const listeners = new Set<() => void>();

function update(patch: Partial<HealthState>) {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useHealthState(): HealthState {
  return useSyncExternalStore(subscribe, () => state);
}

/** Whether this app can reach Health Connect at all: the Android app. */
export function useHealthSupported(): boolean {
  return useSyncExternalStore(subscribe, () => source !== null);
}

/** For stories: a stand-in for the plugin, and no memory of earlier imports. */
export function setHealthSourceForStory(next: HealthSource | null) {
  source = next;
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing was stored.
  }
  state = initial();
  for (const listener of listeners) listener();
}

/**
 * Runs `replace`, which swaps the database's data for another account's,
 * with no import under way. When it did (true), forgets this device's
 * imports, so the next one reads everything. An import that straddled the
 * swap would write the old account's rows into the new one.
 */
export async function withoutHealthImports(
  replace: () => Promise<boolean>,
): Promise<boolean> {
  paused = true;
  queued = null;
  try {
    while (state.running) {
      await new Promise<void>((resolve) => {
        const stop = subscribe(() => {
          stop();
          resolve();
        });
      });
    }
    if (!(await replace())) return false;
    try {
      localStorage.removeItem(KEY);
    } catch {
      // Nothing was stored.
    }
    update({ last: null, sources: {} });
    return true;
  } finally {
    paused = false;
  }
}

/** Reads what Health Connect offers and allows into the state. */
export async function refreshHealth(): Promise<void> {
  if (!source) return;
  try {
    const { status, history } = await source.availability();
    const access = status === "available" ? await source.access() : NO_ACCESS;
    update({ availability: status, historyFeature: history, access });
  } catch {
    update({ availability: "unavailable", access: NO_ACCESS });
  }
}

/**
 * Shows Health Connect's permission screens for `types`, with the history
 * screen when the device has one, and resolves to what is held afterwards.
 */
export async function requestHealthAccess(
  types: readonly HealthType[],
): Promise<HealthAccess> {
  if (!source) return NO_ACCESS;
  await refreshHealth();
  try {
    const access = await source.requestAccess({
      types: [...types],
      history: state.historyFeature,
    });
    update({ access });
  } catch {
    await refreshHealth();
  }
  return state.access;
}

interface TypeRead {
  records: HealthRecord[];
  deleted: string[];
  token: string;
  full: boolean;
}

async function readAll(from: HealthSource, type: HealthType) {
  // Taken before the read, so nothing written during it is missed.
  const { token } = await from.changesToken({ type });
  const records: HealthRecord[] = [];
  let pageToken: string | undefined;
  do {
    const page = await from.readRecords({
      type,
      ...(pageToken !== undefined && { pageToken }),
    });
    records.push(...page.records);
    pageToken = page.pageToken;
  } while (pageToken);
  return { records, deleted: [], token, full: true };
}

/** The changes since `token`; null when it has expired. */
async function readChanges(
  from: HealthSource,
  token: string,
): Promise<TypeRead | null> {
  const read: TypeRead = { records: [], deleted: [], token, full: false };
  for (;;) {
    const page = await from.changes({ token: read.token });
    if (page.expired || !page.token) return null;
    read.records.push(...(page.records ?? []));
    read.deleted.push(...(page.deleted ?? []));
    read.token = page.token;
    if (!page.hasMore) return read;
  }
}

/**
 * Imports the types that are turned on and allowed. `full` reads every
 * record instead of the changes since the last import: needed after a type
 * or a source is switched, and what "Import now" does. One import runs at a
 * time; a request made meanwhile runs after it, and the two are reported
 * as one (`before`).
 */
export async function importHealth(
  client: DbClient,
  options: { full: boolean },
  before = { written: 0, removed: 0 },
): Promise<void> {
  const from = source;
  if (!from || paused) return;
  if (state.running) {
    queued = { client, full: options.full || (queued?.full ?? false) };
    return;
  }
  update({ running: true });
  let counts = before;
  try {
    await refreshHealth();
    const settings = await client.query("settings", undefined);
    const { types, sources_off } = settings.health_connect;
    const allowed = HEALTH_TYPES.filter(
      (type) => types.includes(type) && state.access.types.includes(type),
    );
    if (state.availability !== "available" || allowed.length === 0) {
      update({ failed: false });
      return;
    }
    const device = readDevice();
    const applied = JSON.stringify([allowed, [...sources_off].sort()]);
    // Another phone may have switched a type or a source.
    const full = options.full || device.applied !== applied;
    const records: HealthRecord[] = [];
    const removedIds: string[] = [];
    for (const type of allowed) {
      const token = device.tokens[type];
      // Also before a full read: a deletion is only ever in the changes.
      const changes = token ? await readChanges(from, token) : null;
      // The changes' token stays: one taken for the full read would skip
      // what happened between the two.
      const read =
        changes && !full
          ? changes
          : {
              ...(await readAll(from, type)),
              ...(changes && {
                deleted: changes.deleted,
                token: changes.token,
              }),
            };
      const tracked = trackHealthRecords(device.records[type] ?? {}, read);
      device.records[type] = tracked.map;
      removedIds.push(...tracked.removedIds);
      records.push(...read.records);
      device.tokens[type] = read.token;
      const counts: Record<string, number> = {};
      for (const record of read.records) {
        counts[record.source] = (counts[record.source] ?? 0) + 1;
      }
      // Changes count only what changed: they add apps, not totals.
      device.sources[type] = read.full
        ? counts
        : { ...counts, ...device.sources[type] };
    }
    const result = await client.importHealthRecords({
      records,
      removedIds,
      types: allowed,
      sourcesOff: sources_off,
    });
    device.applied = applied;
    counts = {
      written: before.written + result.written,
      removed: before.removed + result.removed,
    };
    device.last = { at: Date.now(), ...counts };
    // The tokens move only once the records are in the database.
    writeDevice(device);
    update({
      failed: false,
      last: device.last,
      sources: totals(device.sources),
    });
  } catch {
    update({ failed: true });
  } finally {
    update({ running: false });
    const next = queued;
    queued = null;
    if (next) void importHealth(next.client, next, counts);
  }
}

/**
 * Imports into `client` now and whenever the app comes back to the front.
 * Returns a stop function, for when the database closes.
 */
export function startHealthImport(client: DbClient): () => void {
  if (!isNative) return () => {};
  const resume = App.addListener(
    "resume",
    () => void importHealth(client, { full: false }),
  );
  void importHealth(client, { full: false });
  return () => {
    if (queued?.client === client) queued = null;
    void resume.then((handle) => handle.remove());
  };
}

/** Calls `show` when Health Connect's "privacy policy" link opens the app. */
export function onHealthRationale(show: () => void) {
  if (isNative) void healthConnectPlugin.addListener("rationale", show);
}
