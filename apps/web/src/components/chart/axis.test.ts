import { describe, expect, it } from "vitest";
import { type StackedYAxis, stackedAxis } from "./axis.ts";

const pts = (values: number[]) => values.map((v, i) => ({ t: i * 1000, v }));
const kg = (v: number) => `${Math.round(v * 10) / 10} kg`;
const reps = (v: number) => `${Math.round(v)} reps`;

function expectAxis(axis: StackedYAxis | undefined): StackedYAxis {
  expect(axis).toBeDefined();
  if (!axis) throw new Error("expected axis");
  return axis;
}

describe("stackedAxis", () => {
  it("frames data to its exact min and max and labels the panel edges", () => {
    // 79.5..88 would snap to 75..90 (57% filled) with ECharts' splitNumber: 2.
    const weight = expectAxis(
      stackedAxis({ points: pts([80, 88, 79.5]) }, null, 112, kg),
    );
    expect(weight.min).toBe(79.5);
    expect(weight.max).toBe(88);
    expect(weight.labels[0]).toBe(79.5);
    expect(weight.labels.at(-1)).toBe(88);
    expect(weight.interior.length).toBeGreaterThanOrEqual(1);

    // 80..133 would snap to 60..150 (59% filled) with ECharts' splitNumber: 2.
    const lift = expectAxis(
      stackedAxis({ points: pts([80, 120, 133]) }, null, 112, kg),
    );
    expect(lift.min).toBe(80);
    expect(lift.max).toBe(133);
    expect(lift.labels[0]).toBe(80);
    expect(lift.labels.at(-1)).toBe(133);
  });

  it("keeps interior ticks clear of the start and end edge labels", () => {
    const height = 112;
    const axis = expectAxis(
      stackedAxis({ points: pts([83.6, 89.0]) }, null, height, kg),
    );
    const span = axis.max - axis.min;
    for (const tick of axis.interior) {
      const fromBottomPx = ((tick - axis.min) / span) * height;
      expect(fromBottomPx).toBeGreaterThanOrEqual(28 - 0.01);
      expect(height - fromBottomPx).toBeGreaterThanOrEqual(28 - 0.01);
    }
  });

  it("includes both raw points and smoothed values in the extent", () => {
    const axis = expectAxis(
      stackedAxis(
        { points: pts([79, 89]), smoothed: pts([81, 86]) },
        null,
        112,
        kg,
      ),
    );
    expect(axis.min).toBe(79);
    expect(axis.max).toBe(89);
  });

  it("refits to the visible zoom range and returns undefined when empty", () => {
    const series = { points: pts([60, 100, 102, 105]) };
    const zoomed = expectAxis(
      stackedAxis(series, { start: 1000, end: 3000 }, 112, kg),
    );
    expect(zoomed.min).toBe(100);
    expect(zoomed.max).toBe(105);

    const empty = stackedAxis(series, { start: 5000, end: 8000 }, 112, kg);
    expect(empty).toBeUndefined();
  });

  it("handles a constant or single-point series", () => {
    const axis = expectAxis(
      stackedAxis({ points: pts([80, 80]) }, null, 112, kg),
    );
    expect(axis.min).toBeLessThan(80);
    expect(axis.max).toBeGreaterThan(80);
    expect(axis.labels.length).toBeGreaterThanOrEqual(2);
  });

  it("never produces duplicate formatted labels", () => {
    const axis = expectAxis(
      stackedAxis({ points: pts([8, 9]) }, null, 112, reps),
    );
    const formatted = axis.labels.map(reps);
    expect(new Set(formatted).size).toBe(formatted.length);
  });

  it("adapts interior tick count to short and tall panels", () => {
    const series = { points: pts([80, 133]) };
    const compact = expectAxis(stackedAxis(series, null, 64, kg));
    const tall = expectAxis(stackedAxis(series, null, 240, kg));
    expect(compact.interior.length).toBeLessThan(tall.interior.length);
  });
});
