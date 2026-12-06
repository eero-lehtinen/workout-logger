import { describe, expect, it } from "vitest";
import {
  changeOver,
  DAY_MS,
  latestAtOrBefore,
  percentChange,
  type SeriesPoint,
  trailingMean,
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
