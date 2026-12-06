import type { Kysely } from "kysely";
import * as v from "valibot";
import type { IsoDate } from "./domain/calendar.ts";
import { DEFAULT_E1RM_REP_CAP } from "./domain/e1rm.ts";
import { normalizeResets } from "./domain/record-eras.ts";
import { DEFAULT_IDLE_THRESHOLD_MS } from "./domain/session-end.ts";
import {
  DEFAULT_WEIGHT_INCREMENT,
  type DisplayUnits,
  type LengthUnit,
} from "./domain/units.ts";
import type { Database } from "./schema/tables.ts";
import type { Writer } from "./store/write.ts";

const number = (min: number, max: number) =>
  v.pipe(v.number(), v.minValue(min), v.maxValue(max));
const integer = (min: number, max: number) =>
  v.pipe(v.number(), v.integer(), v.minValue(min), v.maxValue(max));

/** Health Connect record types the app can import, each into one built-in metric. */
export const HEALTH_TYPES = ["weight", "body_fat", "lean_body_mass"] as const;
export type HealthType = (typeof HEALTH_TYPES)[number];

export interface HealthConnectSetting {
  types: HealthType[];
  sources_off: string[];
}

export const ALERT_VOLUME_MIN = 5;
export const MAX_RECORD_RESETS = 100;

/** The old levels' gains (0.12, 0.35, 1) as percent of loudness. */
const LEGACY_ALERT_VOLUMES = { low: 30, medium: 55, high: 100 } as const;

/**
 * User settings, one `setting` row per key with the value as JSON. A missing
 * or invalid value (e.g. written by a newer app) reads as the default.
 */
export const SETTINGS = {
  weight_unit: { schema: v.picklist(["kg", "lb"]), default: "kg" },
  /** The +/- step for exercises without their own increment, per display unit. */
  weight_increment_kg: {
    schema: number(0.01, 100),
    default: DEFAULT_WEIGHT_INCREMENT.kg,
  },
  weight_increment_lb: {
    schema: number(0.01, 200),
    default: DEFAULT_WEIGHT_INCREMENT.lb,
  },
  rest_default_s: { schema: integer(0, 3600), default: 120 },
  rest_timer_enabled: { schema: v.boolean(), default: true },
  /**
   * How loud the end-of-rest alert is, in percent of full loudness, relative
   * to the device's own volume. Older apps stored one of three levels, which
   * still sync in from their devices.
   */
  rest_alert_volume: {
    schema: v.union([
      integer(ALERT_VOLUME_MIN, 100),
      v.pipe(
        v.picklist(["low", "medium", "high"]),
        v.transform((level) => LEGACY_ALERT_VOLUMES[level]),
      ),
    ]),
    default: 70,
  },
  /** Display only: sessions keep their start and end times either way. */
  session_timer_shown: { schema: v.boolean(), default: true },
  /** Keeps the screen on while a session is running. */
  keep_screen_awake: { schema: v.boolean(), default: false },
  idle_threshold_s: {
    schema: integer(60, 24 * 3600),
    default: DEFAULT_IDLE_THRESHOLD_MS / 1000,
  },
  e1rm_rep_cap: { schema: integer(1, 30), default: DEFAULT_E1RM_REP_CAP },
  /** Record reset dates, oldest first. See `recordEra`. */
  record_resets: {
    schema: v.pipe(
      v.array(v.pipe(v.string(), v.isoDate(), v.check(isCalendarDate))),
      v.maxLength(MAX_RECORD_RESETS),
      v.transform((dates: IsoDate[]) => normalizeResets(dates)),
    ),
    default: [] as IsoDate[],
  },
  /** The calendar's first column and where weekly stats split. */
  week_start: {
    schema: v.picklist(["monday", "sunday"]),
    default: "monday",
  },
  /**
   * The display unit of metrics stored in cm. Null follows the weight unit
   * (`lengthUnit`).
   */
  length_unit: {
    schema: v.nullable(v.picklist(["cm", "in"])),
    default: null as LengthUnit | null,
  },
  /**
   * What the Health Connect import reads: the record types the user turned
   * on, and the writing apps (package names) turned off. Synced, so a second
   * phone imports the same; each phone still needs its own permissions.
   */
  health_connect: {
    schema: v.object({
      types: v.pipe(
        v.array(v.picklist(HEALTH_TYPES)),
        v.transform((types) => HEALTH_TYPES.filter((t) => types.includes(t))),
      ),
      sources_off: v.pipe(
        v.array(v.pipe(v.string(), v.maxLength(255))),
        v.maxLength(100),
      ),
    }),
    default: { types: [], sources_off: [] } as HealthConnectSetting,
  },
} as const satisfies Record<
  string,
  { schema: v.GenericSchema; default: unknown }
>;

export type SettingKey = keyof typeof SETTINGS;

export type Settings = {
  -readonly [K in SettingKey]: v.InferOutput<(typeof SETTINGS)[K]["schema"]>;
};

export const SETTING_KEYS = Object.keys(SETTINGS) as SettingKey[];

/** Someone who weighs in pounds measures in inches, unless they chose otherwise. */
export function lengthUnit(
  settings: Pick<Settings, "length_unit" | "weight_unit">,
): LengthUnit {
  return settings.length_unit ?? (settings.weight_unit === "lb" ? "in" : "cm");
}

export function displayUnits(
  settings: Pick<Settings, "length_unit" | "weight_unit">,
): DisplayUnits {
  return { weight: settings.weight_unit, length: lengthUnit(settings) };
}

export function defaultSettings(): Settings {
  const settings: Record<string, unknown> = {};
  for (const key of SETTING_KEYS) settings[key] = SETTINGS[key].default;
  return settings as Settings;
}

export async function readSettings(db: Kysely<Database>): Promise<Settings> {
  const rows = await db
    .selectFrom("setting")
    .select(["id", "value_json"])
    .where("id", "in", SETTING_KEYS)
    .where("deleted", "=", 0)
    .execute();
  const settings: Record<string, unknown> = defaultSettings();
  for (const { id, value_json } of rows) {
    const schema: v.GenericSchema = SETTINGS[id as SettingKey].schema;
    const parsed = v.safeParse(schema, parseJson(value_json));
    if (parsed.success) settings[id] = parsed.output;
  }
  return settings as Settings;
}

/** `isoDate` only checks the pattern, so `2026-02-31` would pass it. */
function isCalendarDate(date: string): boolean {
  try {
    Temporal.PlainDate.from(date);
    return true;
  } catch {
    return false;
  }
}

function parseJson(json: string): unknown {
  try {
    return JSON.parse(json);
  } catch {
    return undefined;
  }
}

export async function writeSetting<K extends SettingKey>(
  w: Writer,
  key: K,
  value: Settings[K],
) {
  const schema: v.GenericSchema = SETTINGS[key].schema;
  const valid = v.parse(schema, value);
  await w.put("setting", key, { value_json: JSON.stringify(valid) });
}
