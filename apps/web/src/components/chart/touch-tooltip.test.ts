import { describe, expect, it } from "vitest";
import { beginTouch, moveTouch, tooltipPosition } from "./touch-tooltip.ts";

describe("touch gesture state", () => {
  it("stays pending within tap slop", () => {
    const start = beginTouch(100, 100, true);
    expect(moveTouch(start, 104, 103, true).mode).toBe("pending");
    expect(moveTouch(beginTouch(20, 100, false), 23, 102, false).mode).toBe(
      "pending",
    );
  });

  it("becomes a scrub on a clearly horizontal drag starting on the plot", () => {
    const start = beginTouch(100, 100, true);
    const moved = moveTouch(start, 130, 108, true);
    expect(moved.mode).toBe("scrub");
    expect(moved.lastX).toBe(130);
    expect(moved.plotY).toBe(108);
  });

  it("keeps the last plot y when a horizontal scrub drifts into a panel gap", () => {
    const scrubbing = moveTouch(beginTouch(100, 100, true), 130, 105, true);
    const inGap = moveTouch(scrubbing, 160, 125, false);
    expect(inGap.mode).toBe("scrub");
    expect(inGap.lastX).toBe(160);
    expect(inGap.plotY).toBe(105);
  });

  it("becomes a scroll on vertical or diagonal movement", () => {
    const start = beginTouch(100, 100, true);
    expect(moveTouch(start, 105, 130, true).mode).toBe("scroll");
    // Slightly horizontal diagonal (dx = 15, dy = 14) still counts as scroll.
    expect(moveTouch(start, 115, 114, true).mode).toBe("scroll");
  });

  it("becomes a scroll when the drag started outside the plot", () => {
    const start = beginTouch(20, 100, false);
    expect(moveTouch(start, 80, 100, true).mode).toBe("scroll");
  });

  it("stays in scroll mode once committed, even if the finger turns sideways", () => {
    const scrolling = moveTouch(beginTouch(100, 100, true), 100, 130, true);
    expect(scrolling.mode).toBe("scroll");
    expect(moveTouch(scrolling, 220, 130, true).mode).toBe("scroll");
  });
});

describe("tooltipPosition", () => {
  const size: [number, number] = [140, 60];
  const place = (
    point: [number, number],
    s: [number, number] = size,
    minTop = -500,
  ) => tooltipPosition(point, s, 360, minTop);

  it("goes above the pointer, on the side with more room", () => {
    expect(place([100, 200])).toEqual([128, 124]);
    expect(place([300, 200])).toEqual([132, 124]);
  });

  it("stays beside the pointer when there is no room above", () => {
    const [x, y] = place([100, 30]);
    expect(y).toBe(0);
    expect(x).toBeGreaterThan(100);
  });

  it("takes the side that fits when the pointer is past the middle", () => {
    expect(place([200, 200])).toEqual([32, 124]);
    expect(place([150, 200], [170, 60])).toEqual([178, 124]);
  });

  it("goes above the chart when too wide to go beside the pointer", () => {
    expect(place([180, 30], [220, 90])).toEqual([70, -76]);
    expect(place([20, 30], [380, 90])).toEqual([0, -76]);
  });

  it("stays below the clipping edge", () => {
    expect(place([180, 30], [220, 90], -40)).toEqual([70, -40]);
    // The chart's top 100 px are scrolled out of view.
    expect(place([100, 120], size, 100)).toEqual([128, 100]);
  });
});
