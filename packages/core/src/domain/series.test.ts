import { describe, expect, it } from "vitest";
import {
  changeOver,
  DAY_MS,
  latestAtOrBefore,
  percentChange,
  type SeriesPoint,
  scaleToUnit,
  trailingMean,
  valueRange,
} from "./series.ts";

const day = (d: number, value: number): SeriesPoint => ({
  at: d * DAY_MS,
  value,
});

describe("trailingMean", () => {
  it("averages the points of the window before each point", () => {
    const points = [day(0, 10), day(1, 20), day(2, 30), day(3, 40)];
    expect(trailingMean(points, 2 * DAY_MS).map((p) => p.value)).toEqual([
      10, 15, 25, 35,
    ]);
  });

  it("measures the window in time, so a gap starts it afresh", () => {
    const points = [day(0, 10), day(1, 20), day(30, 50), day(31, 70)];
    expect(trailingMean(points, 7 * DAY_MS)).toEqual([
      day(0, 10),
      day(1, 15),
      day(30, 50),
      day(31, 60),
    ]);
  });

  it("returns the points as they are without a window", () => {
    const points = [day(0, 10), day(1, 20)];
    expect(trailingMean(points, 0)).toEqual(points);
  });

  it("keeps several points of one instant", () => {
    const points = [day(0, 10), day(0, 30)];
    expect(trailingMean(points, DAY_MS).map((p) => p.value)).toEqual([10, 20]);
  });

  it("returns nothing for nothing", () => {
    expect(trailingMean([], DAY_MS)).toEqual([]);
  });
});

describe("percentChange", () => {
  const points = [day(0, 50), day(10, 80), day(20, 100), day(30, 90)];

  it("rebases on the first point from the start time", () => {
    expect(percentChange(points, 5 * DAY_MS)).toEqual([
      day(10, 0),
      day(20, 25),
      day(30, 12.5),
    ]);
    expect(percentChange(points, 10 * DAY_MS)[0]).toEqual(day(10, 0));
  });

  it("is empty past the last point and for a zero base", () => {
    expect(percentChange(points, 31 * DAY_MS)).toEqual([]);
    expect(percentChange([day(0, 0), day(1, 5)], 0)).toEqual([]);
  });
});

describe("latestAtOrBefore", () => {
  const points = [day(1, 1), day(3, 3), day(5, 5)];

  it("finds the newest point not after the time", () => {
    expect(latestAtOrBefore(points, 3 * DAY_MS)).toEqual(day(3, 3));
    expect(latestAtOrBefore(points, 4 * DAY_MS)).toEqual(day(3, 3));
    expect(latestAtOrBefore(points, 99 * DAY_MS)).toEqual(day(5, 5));
  });

  it("finds nothing before the first point", () => {
    expect(latestAtOrBefore(points, 0)).toBeUndefined();
    expect(latestAtOrBefore([], 0)).toBeUndefined();
  });
});

describe("changeOver", () => {
  const points = [day(1, 80), day(3, 82), day(5, 79)];

  it("compares the first and last point of the period", () => {
    expect(changeOver(points, 2 * DAY_MS)).toEqual({
      first: day(3, 82),
      last: day(5, 79),
      delta: -3,
    });
    expect(changeOver(points, 0, 4 * DAY_MS)?.delta).toBe(2);
  });

  it("needs two points in the period", () => {
    expect(changeOver(points, 4 * DAY_MS)).toBeUndefined();
    expect(changeOver(points, 6 * DAY_MS)).toBeUndefined();
    expect(changeOver([], 0)).toBeUndefined();
  });
});

describe("valueRange", () => {
  const points = [day(1, 80), day(3, 86), day(5, 82), day(7, 78)];

  it("finds lowest and highest values in the inclusive range", () => {
    expect(valueRange(points)).toEqual({ min: 78, max: 86 });
    expect(valueRange(points, 2 * DAY_MS, 5 * DAY_MS)).toEqual({
      min: 82,
      max: 86,
    });
    expect(valueRange(points, 3 * DAY_MS, 3 * DAY_MS)).toEqual({
      min: 86,
      max: 86,
    });
  });

  it("handles fractional bounds without pulling in the next timestamp", () => {
    expect(valueRange(points, 1.5 * DAY_MS, 4.5 * DAY_MS)).toEqual({
      min: 86,
      max: 86,
    });
  });

  it("is undefined when no point falls in the range", () => {
    expect(valueRange(points, 8 * DAY_MS)).toBeUndefined();
    expect(valueRange(points, 0, 0.5 * DAY_MS)).toBeUndefined();
    expect(valueRange([])).toBeUndefined();
  });
});

describe("scaleToUnit", () => {
  it("maps the range linearly to 0..1", () => {
    const points = [day(1, 80), day(2, 84), day(3, 88), day(4, 90)];
    expect(scaleToUnit(points, { min: 80, max: 88 })).toEqual([
      day(1, 0),
      day(2, 0.5),
      day(3, 1),
      day(4, 1.25),
    ]);
  });

  it("centers a flat range at 0.5", () => {
    expect(scaleToUnit([day(1, 80), day(2, 80)], { min: 80, max: 80 })).toEqual(
      [day(1, 0.5), day(2, 0.5)],
    );
  });
});
