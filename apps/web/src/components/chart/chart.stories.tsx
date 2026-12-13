import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fireEvent, waitFor, within } from "storybook/test";
import { BarChart, TimeChart, type TimePoint } from "./index.tsx";
import { DAY, date, END, kg, random, sessions } from "./story-data.ts";

function touchEvent(
  type: "touchstart" | "touchmove" | "touchend" | "touchcancel",
  target: Element,
  points: [number, number][],
) {
  const list = points.map(
    ([clientX, clientY], identifier) =>
      new Touch({ identifier, target, clientX, clientY }),
  );
  return new TouchEvent(type, {
    bubbles: true,
    cancelable: true,
    touches: type === "touchend" || type === "touchcancel" ? [] : list,
    changedTouches: list,
  });
}

function visibleTooltip(chartEl: HTMLElement): HTMLElement | null {
  for (const child of chartEl.children) {
    if (!(child instanceof HTMLElement) || child.querySelector("canvas"))
      continue;
    const style = getComputedStyle(child);
    if (
      child.innerHTML &&
      style.display !== "none" &&
      style.visibility !== "hidden"
    )
      return child;
  }
  return null;
}

export default {
  title: "Components/Chart",
  decorators: [
    (Story) => (
      <div className="bg-chalk p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta;

/** Every set of each session: several points per time, below the best. */
function sets(best: readonly TimePoint[]) {
  const rnd = random(7);
  return best.flatMap((p) =>
    [0, 1, 2].map((i) => ({ t: p.t, v: p.v - i * 2 - rnd() * 3 })),
  );
}

const bench = sessions(1, 5, 70, 110);

export const Line: StoryObj = {
  render: () => (
    <TimeChart
      label="Best e1RM"
      height={260}
      series={[
        {
          id: "e1rm",
          label: "Best e1RM",
          points: bench,
          kind: "line",
          color: "ink",
        },
      ]}
      formatValue={kg}
      formatTime={date}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The axis shows only years; the row above it states the exact days (and
    // only appears once the lazy ECharts chunk has mounted, replacing fallback).
    await expect(await canvas.findByText(/2021\s*–.*2026/)).toBeVisible();
    const chartEl = await canvas.findByRole("img", { name: "Best e1RM" });
    await waitFor(() => expect(chartEl.querySelector("canvas")).not.toBeNull());

    const box = chartEl.getBoundingClientRect();
    const cx = box.left + box.width * 0.5;
    const cy = box.top + box.height * 0.4;

    // Vertical touch scroll never opens a tooltip.
    chartEl.dispatchEvent(touchEvent("touchstart", chartEl, [[cx, cy]]));
    expect(visibleTooltip(chartEl)).toBeNull();
    chartEl.dispatchEvent(
      touchEvent("touchmove", chartEl, [[cx + 2, cy + 40]]),
    );
    expect(visibleTooltip(chartEl)).toBeNull();
    chartEl.dispatchEvent(touchEvent("touchend", chartEl, [[cx + 2, cy + 40]]));
    expect(visibleTooltip(chartEl)).toBeNull();

    // A tap opens the tooltip on lift.
    chartEl.dispatchEvent(touchEvent("touchstart", chartEl, [[cx, cy]]));
    expect(visibleTooltip(chartEl)).toBeNull();
    chartEl.dispatchEvent(touchEvent("touchend", chartEl, [[cx, cy]]));
    await waitFor(() => expect(visibleTooltip(chartEl)).not.toBeNull());

    // Scrolling the page hides the open tooltip.
    document.dispatchEvent(new Event("scroll"));
    await waitFor(() => expect(visibleTooltip(chartEl)).toBeNull());

    // A horizontal scrub opens the tooltip while dragging and keeps it on lift.
    chartEl.dispatchEvent(touchEvent("touchstart", chartEl, [[cx, cy]]));
    chartEl.dispatchEvent(touchEvent("touchmove", chartEl, [[cx + 30, cy]]));
    await waitFor(() => expect(visibleTooltip(chartEl)).not.toBeNull());
    chartEl.dispatchEvent(touchEvent("touchend", chartEl, [[cx + 30, cy]]));
    expect(visibleTooltip(chartEl)).not.toBeNull();
  },
};

/** About 1000 points, three per time. */
export const EverySet: StoryObj = {
  render: () => (
    <TimeChart
      label="Every set's e1RM"
      height={260}
      series={[
        {
          id: "sets",
          label: "Set e1RM",
          points: sets(bench),
          kind: "points",
          color: "ink",
        },
      ]}
      formatValue={kg}
      formatTime={date}
    />
  ),
};

const weeks = (() => {
  const rnd = random(11);
  const monday = END - 4 * DAY;
  return Array.from({ length: 250 }, (_, i) => ({
    x: monday - (249 - i) * 7 * DAY,
    v: Math.max(0, Math.round(2.6 + (rnd() - 0.5) * 3.5)),
  }));
})();
const average = weeks.reduce((sum, w) => sum + w.v, 0) / weeks.length;

export const WeeklyBars: StoryObj = {
  render: () => (
    <BarChart
      label="Sessions per week"
      xKind="time"
      height={180}
      bars={weeks}
      formatX={(x) => `Week of ${date(x)}`}
      formatValue={(v) => `${v} ${v === 1 ? "session" : "sessions"}`}
      formatTick={String}
      reference={{ value: average, label: `Average ${average.toFixed(1)}` }}
    />
  ),
  play: async ({ canvasElement }) => {
    // The last bar is the week of Monday Oct 26, 2026, through Sunday Nov 1.
    await expect(
      await within(canvasElement).findByText(/2022\s*–\s*(Nov 1, |1 Nov )2026/),
    ).toBeVisible();
  },
};

export const CategoryBars: StoryObj = {
  render: () => (
    <BarChart
      label="Days between sessions"
      xKind="category"
      height={160}
      color="ink-muted"
      bars={[1, 2, 3, 4, 5, 6, 7].map((d) => ({
        x: d,
        v: [40, 90, 60, 25, 9, 4, 6][d - 1] ?? 0,
      }))}
      formatX={(x) => (x === 7 ? "7+" : String(x))}
      formatValue={(v) => `${v} times`}
      formatTick={String}
    />
  ),
};

const allSets = sets(bench);

function ResizableChart() {
  const [height, setHeight] = useState(260);
  return (
    <TimeChart
      label="Resizable e1RM"
      height={height}
      resize={{
        min: 180,
        max: 600,
        // Snap to 10 px steps to exercise reconciliation when onResize adjusts height.
        onResize: (next) => setHeight(Math.round(next / 10) * 10),
        onReset: () => setHeight(260),
      }}
      series={[
        {
          id: "sets",
          label: "Set e1RM",
          points: allSets,
          kind: "points",
          color: "ink",
        },
      ]}
      formatValue={kg}
      formatTime={date}
    />
  );
}

const nextFrame = () =>
  new Promise<number>((resolve) => requestAnimationFrame(resolve));

export const Resizable: StoryObj = {
  render: () => <ResizableChart />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const chartEl = await canvas.findByRole("img", { name: "Resizable e1RM" });
    await waitFor(() => expect(chartEl.querySelector("canvas")).not.toBeNull());
    const handle = await canvas.findByRole("separator", {
      name: "Resize Resizable e1RM",
    });
    const canvasEl = chartEl.querySelector("canvas");
    const boxEl = chartEl.parentElement;
    if (!canvasEl || !boxEl) throw new Error("Chart canvas not mounted");
    const initialCanvasHeight = canvasEl.height;

    // Multiple pointermove events in one frame coalesce into a single rAF
    // resize without applying any CSS scale transform.
    fireEvent.pointerDown(handle, { pointerId: 1, clientY: 100 });
    for (let i = 1; i <= 10; i++) {
      fireEvent.pointerMove(handle, {
        pointerId: 1,
        clientY: 100 + i * 15 + 3,
      });
    }
    expect(canvasEl.height).toBe(initialCanvasHeight);
    await nextFrame();
    expect(Number(handle.getAttribute("aria-valuenow"))).toBe(413);
    expect(boxEl.style.height).toBe("413px");
    expect(chartEl.style.transform).toBe("");
    expect(canvasEl.style.height).toBe("413px");

    // Releasing reconciles the snapped height synchronously in the same commit.
    fireEvent.pointerUp(handle, { pointerId: 1, clientY: 253 });
    expect(Number(handle.getAttribute("aria-valuenow"))).toBe(410);
    expect(boxEl.style.height).toBe("410px");
    expect(canvasEl.style.height).toBe("410px");
    const committedCanvasHeight = canvasEl.height;

    // A click without movement leaves the canvas untouched.
    fireEvent.pointerDown(handle, { pointerId: 2, clientY: 200 });
    fireEvent.pointerUp(handle, { pointerId: 2, clientY: 200 });
    await nextFrame();
    expect(boxEl.style.height).toBe("410px");
    expect(canvasEl.height).toBe(committedCanvasHeight);

    // Cancelling a drag reverts both the box height and the canvas height.
    fireEvent.pointerDown(handle, { pointerId: 3, clientY: 200 });
    fireEvent.pointerMove(handle, { pointerId: 3, clientY: 320 });
    await nextFrame();
    expect(boxEl.style.height).toBe("530px");
    expect(canvasEl.style.height).toBe("530px");
    fireEvent.pointerCancel(handle, { pointerId: 3, clientY: 320 });
    expect(Number(handle.getAttribute("aria-valuenow"))).toBe(410);
    expect(boxEl.style.height).toBe("410px");
    expect(canvasEl.style.height).toBe("410px");
    expect(canvasEl.height).toBe(committedCanvasHeight);

    // Horizontal width changes still resize the chart after explicit drag sizing.
    const wrapper = boxEl.parentElement;
    if (!wrapper) throw new Error("Chart wrapper missing");
    const prevWidth = canvasEl.style.width;
    wrapper.style.width = "320px";
    await waitFor(() => expect(canvasEl.style.width).not.toBe(prevWidth));
    wrapper.style.width = "";

    // Keyboard step and double-click reset still work.
    fireEvent.keyDown(handle, { key: "ArrowDown" });
    await waitFor(() =>
      expect(Number(handle.getAttribute("aria-valuenow"))).toBe(430),
    );
    expect(canvasEl.style.height).toBe("430px");
    fireEvent.doubleClick(handle);
    await waitFor(() =>
      expect(Number(handle.getAttribute("aria-valuenow"))).toBe(260),
    );
    expect(canvasEl.style.height).toBe("260px");
  },
};
