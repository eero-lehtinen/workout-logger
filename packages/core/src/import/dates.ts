/**
 * The date notations an import reads: `2026-03-18`, `18.3.2026` (also with
 * `/` or `-`), and `3/18/2026`. A value may carry a time after the date.
 */
export const DATE_FORMATS = ["iso", "dmy", "mdy"] as const;
export type DateFormat = (typeof DATE_FORMATS)[number];

export interface ParsedDate {
  year: number;
  month: number;
  day: number;
  /** The time written after the date, if any. */
  time: ParsedTime | null;
  /** Set when the text names its own offset: the instant, whatever the zone. */
  instant: number | null;
}

export interface ParsedTime {
  hour: number;
  minute: number;
  second: number;
}

const TIME = String.raw`(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?(?:\s*([ap])\.?m\.?)?`;
const TIME_ONLY = new RegExp(`^${TIME}$`, "i");
const TAIL = String.raw`(?:(?:[T ,]|\s+(?:klo|at)\s+)\s*${TIME})?`;
const ISO = new RegExp(String.raw`^(\d{4})-(\d{1,2})-(\d{1,2})${TAIL}$`, "i");
const PARTS = new RegExp(
  String.raw`^(\d{1,2})([./-])(\d{1,2})\2(\d{4})${TAIL}$`,
  "i",
);
const OFFSET = /(?:Z|[+-]\d{2}:?\d{2})$/i;

function time(
  hour: string | undefined,
  minute: string | undefined,
  second: string | undefined,
  half: string | undefined,
): ParsedTime | null | undefined {
  if (hour === undefined || minute === undefined) return null;
  let h = Number(hour);
  if (half) {
    if (h < 1 || h > 12) return undefined;
    h = (h % 12) + (half.toLowerCase() === "p" ? 12 : 0);
  }
  const parsed = {
    hour: h,
    minute: Number(minute),
    second: Number(second ?? 0),
  };
  return parsed.hour < 24 && parsed.minute < 60 && parsed.second < 60
    ? parsed
    : undefined;
}

/** A time of day: `7:30`, `07.30`, `7:30:15`, `7:30 PM`. */
export function parseTime(text: string): ParsedTime | null {
  const m = TIME_ONLY.exec(text.trim());
  return (m && time(m[1], m[2], m[3], m[4])) ?? null;
}

function valid(year: number, month: number, day: number): boolean {
  try {
    Temporal.PlainDate.from({ year, month, day }, { overflow: "reject" });
    return true;
  } catch {
    return false;
  }
}

function instant(text: string): number | null {
  try {
    return Temporal.Instant.from(text).epochMilliseconds;
  } catch {
    return null;
  }
}

/** Reads `text` as `format`; null when it isn't a date in that notation. */
export function parseDate(text: string, format: DateFormat): ParsedDate | null {
  const trimmed = text.trim();
  if (format === "iso") {
    if (OFFSET.test(trimmed) && trimmed.includes("T")) {
      const ms = instant(trimmed);
      const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
      if (ms === null || !m) return null;
      return {
        year: Number(m[1]),
        month: Number(m[2]),
        day: Number(m[3]),
        time: null,
        instant: ms,
      };
    }
    const m = ISO.exec(trimmed);
    if (!m) return null;
    const t = time(m[4], m[5], m[6], m[7]);
    const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (t === undefined || !valid(year, month, day)) return null;
    return { year, month, day, time: t, instant: null };
  }
  const m = PARTS.exec(trimmed);
  if (!m) return null;
  // A dot only ever separates day.month.year.
  if (format === "mdy" && m[2] === ".") return null;
  const [first, second, year] = [Number(m[1]), Number(m[3]), Number(m[4])];
  const [day, month] = format === "dmy" ? [first, second] : [second, first];
  const t = time(m[5], m[6], m[7], m[8]);
  if (t === undefined || !valid(year, month, day)) return null;
  return { year, month, day, time: t, instant: null };
}

/**
 * The notations that read the most of `samples`, empty ones aside, when
 * that is more than half of them: a file with a few unreadable dates still
 * has a notation, and those lines are reported as invalid. Two results mean
 * the file doesn't say whether the day or the month comes first, and the
 * user must.
 */
export function fittingDateFormats(samples: readonly string[]): DateFormat[] {
  const filled = samples.filter((s) => s.trim() !== "");
  const read = DATE_FORMATS.map(
    (format) => filled.filter((s) => parseDate(s, format) !== null).length,
  );
  const most = Math.max(...read);
  if (most * 2 <= filled.length) return [];
  return DATE_FORMATS.filter((_, i) => read[i] === most);
}

/**
 * The instant of a parsed date in `tz`. Without a time it is noon, so a
 * later change of zone can't move the value to another day.
 */
export function dateInstant(
  date: ParsedDate,
  time: ParsedTime | null,
  tz: string,
): number {
  if (date.instant !== null) return date.instant;
  const at = time ?? date.time ?? { hour: 12, minute: 0, second: 0 };
  return Temporal.PlainDateTime.from({
    year: date.year,
    month: date.month,
    day: date.day,
    ...at,
  }).toZonedDateTime(tz).epochMilliseconds;
}
