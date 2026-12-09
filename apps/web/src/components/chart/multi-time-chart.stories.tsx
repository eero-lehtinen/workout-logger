import type { Meta, StoryObj } from "@storybook/react-vite";
import { DAY_MS, trailingMean } from "@workout-logger/core";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { echarts } from "./echarts.ts";
import { type MultiSeries, MultiTimeChart } from "./index.tsx";
import { currentWindow } from "./pinch.ts";
import { bodyWeight, date, kg, sessions, waist } from "./story-data.ts";

function tapChart(chartEl: HTMLElement, fx: number, fy: number) {
  const box = chartEl.getBoundingClientRect();
  const clientX = box.left + box.width * fx;
  const clientY = box.top + box.height * fy;
  const touch = new Touch({ identifier: 0, target: chartEl, clientX, clientY });
  chartEl.dispatchEvent(
    new TouchEvent("touchstart", {
      bubbles: true,
      cancelable: true,
      touches: [touch],
      changedTouches: [touch],
    }),
  );
  chartEl.dispatchEvent(
    new TouchEvent("touchend", {
      bubbles: true,
      cancelable: true,
      touches: [],
      changedTouches: [touch],
    }),
  );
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
  title: "Components/MultiTimeChart",
  decorators: [
    (Story) => (
      <div className="bg-chalk p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta;

const number = (digits: number, sign = false) =>
  new Intl.NumberFormat(undefined, {
    maximumFractionDigits: digits,
    ...(sign && { signDisplay: "exceptZero" as const }),
  });
const perMonth = (unit: string) => (perDay: number) =>
  `${number(1, true).format(perDay * 30.44)} ${unit} per month`;

const weight = bodyWeight();

/** Three units and three densities: daily, every third week, twice a week. */
const series: MultiSeries[] = [
  {
    id: "weight",
    label: "Body weight",
    color: "day-1",
    points: weight,
    smoothed: trailingMean(
      weight.map((p) => ({ at: p.t, value: p.v })),
      7 * DAY_MS,
    ).map((p) => ({ t: p.at, v: p.value })),
    formatValue: kg,
    formatTrend: perMonth("kg"),
  },
  {
    id: "waist",
    label: "Waist",
    color: "day-2",
    points: waist(),
    formatValue: (v) => `${number(1).format(v)} cm`,
    formatTrend: perMonth("cm"),
  },
  {
    id: "bench",
    label: "Bench press e1RM",
    color: "day-3",
    points: sessions(1, 3, 85, 110),
    formatValue: kg,
    formatTrend: perMonth("kg"),
  },
];

const shared = {
  label: "Cut",
  series,
  formatTime: date,
  formatDay: date,
  formatPercent: (v: number) => `${number(1, true).format(v)} %`,
  formatPercentTrend: perMonth("%"),
};

/** A panel per series, each with its own axis, on one time axis. */
export const Stacked: StoryObj = {
  render: () => <MultiTimeChart {...shared} mode="stacked" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("img", { name: "Cut" })).toBeVisible();
    const summary = await canvas.findByRole(
      "list",
      { name: "Series summary" },
      { timeout: 5000 },
    );
    await expect(within(summary).getByText(/Body weight/)).toBeVisible();
    await expect(
      within(summary).getByText(/[-−+][\d.,]+ cm per month/),
    ).toBeVisible();
    await expect(within(summary).getByText(/Bench press e1RM/)).toBeVisible();
  },
};

/**
 * A series that starts halfway: its panel keeps the time axis of the
 * others, so its first point is in the middle.
 */
export const LaterStart: StoryObj = {
  render: () => {
    const [first, second] = series as [MultiSeries, MultiSeries];
    const half = weight[Math.floor(weight.length / 2)]?.t ?? 0;
    const late = {
      ...second,
      points: second.points.filter((p) => p.t >= half),
    };
    return <MultiTimeChart {...shared} series={[first, late]} mode="stacked" />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("img", { name: "Cut" })).toBeVisible();
  },
};

/** One panel: each series fitted to its own min–max in view; zooming survives re-renders. */
export const Scaled: StoryObj = {
  render: () => <MultiTimeChart {...shared} mode="scaled" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const chartEl = await canvas.findByRole("img", { name: "Cut" });
    await expect(chartEl).toBeVisible();
    const summary = await canvas.findByRole(
      "list",
      { name: "Series summary" },
      { timeout: 5000 },
    );
    await expect(within(summary).getByText(/Body weight/)).toBeVisible();
    await expect(within(summary).getByText(/Bench press e1RM/)).toBeVisible();
    await expect(within(summary).getByText(/cm – .*cm/)).toBeVisible();
    await expect(
      within(summary).getByText(/[-−+][\d.,]+ cm per month/),
    ).toBeVisible();

    const instance = echarts.getInstanceByDom(chartEl);
    if (!instance) throw new Error("missing ECharts instance");
    instance.dispatchAction({ type: "dataZoom", start: 20, end: 60 });
    const showAll = await canvas.findByRole("button", { name: "Show all" });
    await expect(showAll).toBeVisible();
    await expect(canvas.getByText("In the shown range")).toBeVisible();
    // Wait a tick for the re-render's useChartOption effect, then confirm zoom held.
    await waitFor(() => {
      const w = currentWindow(instance);
      expect(w?.start).toBeGreaterThan(15);
      expect(w?.end).toBeLessThan(65);
    });
    await userEvent.click(showAll);
    await waitFor(() =>
      expect(canvas.queryByRole("button", { name: "Show all" })).toBeNull(),
    );
  },
};

/** One panel: each series as % change from its first value in view. */
export const Overlay: StoryObj = {
  render: () => <MultiTimeChart {...shared} mode="overlay" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const summary = await canvas.findByRole(
      "list",
      { name: "Series summary" },
      { timeout: 5000 },
    );
    await expect(
      within(summary).getAllByText(/[-−+][\d.,]+ % per month/),
    ).toHaveLength(3);
    const chartEl = await canvas.findByRole("img", { name: "Cut" });
    await waitFor(() => expect(chartEl.querySelector("canvas")).not.toBeNull());

    // On narrow phone widths the tooltip stays compact and inside the chart.
    tapChart(chartEl, 0.5, 0.4);
    const tip = await waitFor(() => {
      const found = visibleTooltip(chartEl);
      expect(found).not.toBeNull();
      return found as HTMLElement;
    });
    const chartBox = chartEl.getBoundingClientRect();
    const tipBox = tip.getBoundingClientRect();
    expect(tipBox.width).toBeLessThanOrEqual(260);
    expect(tipBox.left).toBeGreaterThanOrEqual(chartBox.left - 1);
    expect(tipBox.right).toBeLessThanOrEqual(chartBox.right + 1);
  },
};

/** Six series with long names stay compact on a narrow phone screen. */
export const SixPanels: StoryObj = {
  render: () => (
    <MultiTimeChart
      {...shared}
      mode="stacked"
      series={[1, 2, 3, 4, 5, 6].map((i) => ({
        id: `lift-${i}`,
        label: `Incline Dumbbell Bench Press ${i} · Best e1RM`,
        color: `day-${i}` as MultiSeries["color"],
        points: sessions(i, 2, 40 + i * 10, 60 + i * 12),
        formatValue: kg,
      }))}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const chartEl = await waitFor(() => {
      const el = canvas.getByRole("img", { name: "Cut" });
      expect(el.querySelector("canvas")).not.toBeNull();
      return el;
    });

    // Tapping a lower stacked panel (not just the first) opens a bounded tooltip.
    tapChart(chartEl, 0.5, 0.75);
    const tip = await waitFor(() => {
      const found = visibleTooltip(chartEl);
      expect(found).not.toBeNull();
      return found as HTMLElement;
    });
    const chartBox = chartEl.getBoundingClientRect();
    const tipBox = tip.getBoundingClientRect();
    expect(tipBox.width).toBeLessThanOrEqual(260);
    expect(tipBox.left).toBeGreaterThanOrEqual(chartBox.left - 1);
    expect(tipBox.right).toBeLessThanOrEqual(chartBox.right + 1);
  },
};
