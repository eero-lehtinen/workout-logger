import type { TimePoint } from "./types.ts";

/* Made-up series for the chart stories. */

export const DAY = 24 * 3600_000;
export const END = Date.UTC(2026, 9, 30);

/** Deterministic noise, so screenshots don't change between runs. */
export function random(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A lift trained about twice a week for `years`, with a slow climb. */
export function sessions(
  seed: number,
  years: number,
  from: number,
  to: number,
) {
  const rnd = random(seed);
  const points: TimePoint[] = [];
  const start = END - years * 365 * DAY;
  for (let t = start; t <= END; t += (2 + Math.floor(rnd() * 4)) * DAY) {
    const progress = (t - start) / (END - start);
    const v = from + (to - from) * Math.sqrt(progress) + (rnd() - 0.5) * 6;
    points.push({ t: t + 18 * 3600_000, v: Math.round(v * 2) / 2 });
  }
  return points;
}

/** Most mornings of three years, drifting down. */
export function bodyWeight() {
  const rnd = random(3);
  const points: TimePoint[] = [];
  let v = 82;
  for (let t = END - 3 * 365 * DAY; t <= END; t += DAY) {
    v += (rnd() - 0.52) * 0.3;
    if (rnd() < 0.6) points.push({ t: t + 7 * 3600_000, v });
  }
  return points;
}

/** A tape measurement every third week of three years. */
export function waist() {
  const rnd = random(5);
  const points: TimePoint[] = [];
  const start = END - 3 * 365 * DAY;
  for (let t = start; t <= END; t += 21 * DAY) {
    const progress = (t - start) / (END - start);
    points.push({
      t: t + 8 * 3600_000,
      v: Math.round((90 - progress * 6 + (rnd() - 0.5)) * 2) / 2,
    });
  }
  return points;
}

export const kg = (v: number) =>
  `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(v)} kg`;

export const date = (t: number) =>
  new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(t);
