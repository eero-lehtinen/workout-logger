import type { Meta } from "@storybook/react-vite";
import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
import { setAccountForStory } from "../../../lib/account.ts";
import {
  withChartViews,
  withMeasurementsAndHistory,
} from "../../../stories/fixtures.ts";
import { pageStory } from "../../../stories/page.tsx";
import { choose } from "../../../stories/select.ts";

export default {
  title: "Screens/Body chart",
  beforeEach: () => {
    setAccountForStory({ status: "signed-out", expired: false });
    return () => setAccountForStory({ status: "unknown" });
  },
} satisfies Meta;

const page = (canvasElement: HTMLElement) => ({
  canvas: within(canvasElement),
  body: within(canvasElement.ownerDocument.body),
});

const TREND = { timeout: 5000 };

/** Three series of three units: daily weight, a tape every other week, a lift. */
export const Stacked = pageStory({
  fixture: withChartViews,
  url: () => "/history/body",
  play: async ({ canvasElement }) => {
    const { canvas } = page(canvasElement);
    await expect(
      await canvas.findByRole("img", { name: "Cut: chart" }),
    ).toBeVisible();
    // On a phone, mode and period collapse to compact dropdowns.
    await expect(
      canvas.getByRole("combobox", { name: "Chart mode" }),
    ).toHaveTextContent("Stacked");
    await expect(
      canvas.getByRole("combobox", { name: "Period" }),
    ).toBeVisible();
    const legend = within(
      await canvas.findByRole("list", { name: "Series" }, TREND),
    );
    const weight = legend.getByRole("button", { name: /^Body weight\b/ });
    await expect(weight).toBeVisible();
    await expect(weight).toHaveTextContent(/[-−][\d.,]+ kg\/mo/);
    const bench = legend.getByRole("button", {
      name: /^Barbell Bench Press · Best e1RM\b/,
    });
    await expect(bench).toBeVisible();
    await expect(bench).toHaveTextContent(/\+[\d.,]+ kg\/mo/);
  },
});

export const StackedPc = pageStory({
  fixture: withChartViews,
  url: () => "/history/body",
  viewport: "pc",
  play: async ({ canvasElement }) => {
    const { canvas } = page(canvasElement);
    await canvas.findByRole("img", { name: "Cut: chart" });
    // On wide screens, period and mode stay segmented buttons.
    await expect(
      canvas.getByRole("button", { name: "Stacked", pressed: true }),
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "All", pressed: true }),
    ).toBeVisible();
  },
});

export const StackedDark = pageStory({
  fixture: withChartViews,
  url: () => "/history/body",
  theme: "dark",
});

export const StackedNarrow = pageStory({
  fixture: withChartViews,
  url: () => "/history/body",
  viewport: "phoneNarrow",
});

export const StackedFinnish = pageStory({
  fixture: withChartViews,
  url: () => "/history/body",
  language: "fi",
  play: async ({ canvasElement }) => {
    const { canvas } = page(canvasElement);
    await expect(
      await canvas.findByRole("img", { name: "Cut: kaavio" }),
    ).toBeVisible();
    await expect(
      canvas.getByRole("combobox", { name: "Kaavion tila" }),
    ).toHaveTextContent("Allekkain");
    await expect(canvas.getByRole("combobox", { name: "Jakso" })).toBeVisible();
  },
});

export const StackedNarrowFinnish = pageStory({
  fixture: withChartViews,
  url: () => "/history/body",
  viewport: "phoneNarrow",
  language: "fi",
  play: async ({ canvasElement }) => {
    const { canvas } = page(canvasElement);
    await expect(
      await canvas.findByRole("img", { name: "Cut: kaavio" }),
    ).toBeVisible();
    await expect(
      canvas.getByRole("combobox", { name: "Kaavion tila" }),
    ).toHaveTextContent("Allekkain");
    const scroller = canvasElement.querySelector<HTMLElement>(
      "[data-scroll-restoration-id]",
    );
    expect(scroller?.scrollWidth).toBeLessThanOrEqual(
      scroller?.clientWidth ?? 0,
    );
  },
});

/** Each series spans its own min–max in view; ranges and rates live in the legend. */
export const Scaled = pageStory({
  fixture: withChartViews,
  url: () => "/history/body",
  play: async ({ canvasElement }) => {
    const { canvas } = page(canvasElement);
    await canvas.findByRole("img", { name: "Cut: chart" });
    await choose(canvasElement, "Chart mode", "Own scale");
    const legend = within(
      await canvas.findByRole("list", { name: "Series" }, TREND),
    );
    const weight = legend.getByRole("button", { name: /^Body weight\b/ });
    await waitFor(() => expect(weight).toHaveTextContent(/kg – .*kg/));
    await expect(weight).toHaveTextContent(/[-−][\d.,]+ kg\/mo/);
    const bench = legend.getByRole("button", {
      name: /^Barbell Bench Press · Best e1RM\b/,
    });
    await expect(bench).toHaveTextContent(/\+[\d.,]+ kg\/mo/);
    await expect(
      canvas.getByRole("combobox", { name: "Chart mode" }),
    ).toHaveTextContent("Own scale");
  },
});

export const ScaledPc = pageStory({
  fixture: withChartViews,
  url: () => "/history/body",
  viewport: "pc",
  play: async ({ canvasElement }) => {
    const { canvas } = page(canvasElement);
    await canvas.findByRole("img", { name: "Cut: chart" });
    await userEvent.click(canvas.getByRole("button", { name: "Own scale" }));
    const legend = within(
      await canvas.findByRole("list", { name: "Series" }, TREND),
    );
    await waitFor(
      () =>
        expect(
          legend.getByRole("button", { name: /^Body weight\b/ }),
        ).toHaveTextContent(/kg – .*kg/),
      TREND,
    );
  },
});

/** Resizing the chart remembers the height on this device and resets on Home / double-click. */
export const ResizeHeight = pageStory({
  fixture: withChartViews,
  url: () => "/history/body",
  viewport: "pc",
  play: async ({ canvasElement }) => {
    const { canvas } = page(canvasElement);
    await canvas.findByRole("img", { name: "Cut: chart" });

    // Stacked mode remembers per-panel height independently from single-panel modes.
    const stackedChart = await canvas.findByRole("img", { name: "Cut: chart" });
    await waitFor(() =>
      expect(stackedChart.querySelector("canvas")).not.toBeNull(),
    );
    const stackedCanvas = stackedChart.querySelector("canvas");
    if (!stackedCanvas) throw new Error("Stacked chart canvas missing");
    const stackedHandle = await canvas.findByRole("separator", {
      name: "Resize Cut: chart",
    });
    const stackedInitial = Number(stackedHandle.getAttribute("aria-valuenow"));
    fireEvent.pointerDown(stackedHandle, { pointerId: 1, clientY: 100 });
    fireEvent.pointerMove(stackedHandle, { pointerId: 1, clientY: 190 });
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(stackedCanvas.style.height).toBe(`${stackedInitial + 90}px`);
    fireEvent.pointerUp(stackedHandle, { pointerId: 1, clientY: 190 });
    await waitFor(() =>
      expect(Number(stackedHandle.getAttribute("aria-valuenow"))).toBe(
        stackedInitial + 90,
      ),
    );
    expect(stackedCanvas.style.height).toBe(`${stackedInitial + 90}px`);
    expect(localStorage.getItem("chart-height:body-stacked")).not.toBeNull();
    expect(localStorage.getItem("chart-height:body")).toBeNull();
    fireEvent.doubleClick(stackedHandle);
    await waitFor(() =>
      expect(Number(stackedHandle.getAttribute("aria-valuenow"))).toBe(
        stackedInitial,
      ),
    );
    expect(localStorage.getItem("chart-height:body-stacked")).toBeNull();

    // Single-panel mode (Own scale) remembers its own height and supports keyboard steps.
    await userEvent.click(canvas.getByRole("button", { name: "Own scale" }));
    const handle = await canvas.findByRole("separator", {
      name: "Resize Cut: chart",
    });
    const initial = Number(handle.getAttribute("aria-valuenow"));
    handle.focus();
    await userEvent.keyboard("[ArrowDown]");
    await waitFor(() =>
      expect(Number(handle.getAttribute("aria-valuenow"))).toBe(initial + 24),
    );
    expect(localStorage.getItem("chart-height:body")).toBe(
      String(initial + 24),
    );
    await userEvent.keyboard("[Home]");
    await waitFor(() =>
      expect(Number(handle.getAttribute("aria-valuenow"))).toBe(initial),
    );
    expect(localStorage.getItem("chart-height:body")).toBeNull();
  },
});

/** % change from each series' first value in view; the mode is saved. */
export const Overlay = pageStory({
  fixture: withChartViews,
  url: () => "/history/body",
  play: async ({ canvasElement }) => {
    const { canvas } = page(canvasElement);
    await canvas.findByRole("img", { name: "Cut: chart" });
    await choose(canvasElement, "Chart mode", "% change");
    const legend = within(
      await canvas.findByRole("list", { name: "Series" }, TREND),
    );
    await waitFor(
      () =>
        expect(
          legend.getByRole("button", { name: /^Body weight\b/ }),
        ).toHaveTextContent(/[-−][\d.,]+ %\/mo/),
      TREND,
    );
    await expect(
      canvas.getByRole("combobox", { name: "Chart mode" }),
    ).toHaveTextContent("% change");
  },
});

export const OverlayPc = pageStory({
  fixture: withChartViews,
  url: () => "/history/body",
  viewport: "pc",
  play: async ({ canvasElement }) => {
    const { canvas } = page(canvasElement);
    await canvas.findByRole("img", { name: "Cut: chart" });
    await userEvent.click(canvas.getByRole("button", { name: "% change" }));
    const legend = within(
      await canvas.findByRole("list", { name: "Series" }, TREND),
    );
    await waitFor(
      () =>
        expect(
          legend.getByRole("button", { name: /^Body weight\b/ }),
        ).toHaveTextContent(/%\/mo/),
      TREND,
    );
  },
});

/** A view made from nothing: named, then a measurement and an exercise. */
export const NewView = pageStory({
  fixture: withMeasurementsAndHistory,
  url: () => "/history/body",
  play: async ({ canvasElement }) => {
    const { canvas, body } = page(canvasElement);
    await userEvent.click(
      await canvas.findByRole("button", { name: "New view" }),
    );
    await userEvent.type(
      await body.findByRole("textbox", { name: "Name" }),
      "Strength",
    );
    await userEvent.click(body.getByRole("button", { name: "Create" }));
    await waitFor(() => expect(body.queryByRole("dialog")).toBeNull());
    await expect(
      await canvas.findByText("Add a measurement or an exercise to chart it."),
    ).toBeVisible();

    await userEvent.click(canvas.getByRole("button", { name: "Add" }));
    await userEvent.click(
      await body.findByRole("menuitem", { name: "Measurement" }),
    );
    const metrics = within(
      await body.findByRole("dialog", { name: "Add a measurement" }),
    );
    // A sided metric is offered once per side that has values.
    await waitFor(() =>
      expect(
        metrics.getByRole("button", { name: "Upper arm L" }),
      ).toBeVisible(),
    );
    await expect(metrics.getByRole("button", { name: "Calf R" })).toBeVisible();
    await expect(metrics.queryByRole("button", { name: "Calf L" })).toBeNull();
    await userEvent.click(metrics.getByRole("button", { name: "Body weight" }));
    await waitFor(() => expect(body.queryByRole("dialog")).toBeNull());
    await expect(
      await canvas.findByRole("img", { name: "Strength: chart" }),
    ).toBeVisible();

    await userEvent.click(canvas.getByRole("button", { name: "Add" }));
    await userEvent.click(
      await body.findByRole("menuitem", { name: "Exercise" }),
    );
    const picker = within(
      await body.findByRole("dialog", { name: "Add an exercise" }),
    );
    await userEvent.click(
      await picker.findByRole("button", { name: /^Barbell Bench Press/ }),
    );
    await waitFor(() => expect(body.queryByRole("dialog")).toBeNull());
    await expect(
      await canvas.findByRole("button", {
        name: /^Barbell Bench Press · Best e1RM\b/,
      }),
    ).toBeVisible();
    // Body weight starts with a week's average, a lift with none.
    await userEvent.click(
      canvas.getByRole("button", { name: /^Body weight\b/ }),
    );
    await body.findByRole("menuitemradio", {
      name: "7-day average",
      checked: true,
    });
    await userEvent.keyboard("[Escape]");
    await waitFor(() => expect(body.queryByRole("menu")).toBeNull());
  },
});

/** A chip's menu: smoothing, the exercise's value, and removing the series. */
export const EditSeries = pageStory({
  fixture: withChartViews,
  url: () => "/history/body",
  play: async ({ canvasElement }) => {
    const { canvas, body } = page(canvasElement);
    await canvas.findByRole("img", { name: "Cut: chart" });
    await userEvent.click(
      await canvas.findByRole("button", { name: /^Waist\b/ }, TREND),
    );
    await userEvent.click(
      await body.findByRole("menuitemradio", { name: "30-day average" }),
    );
    await waitFor(() => expect(body.queryByRole("menu")).toBeNull());
    await userEvent.click(
      await canvas.findByRole("button", { name: /^Waist\b/ }, TREND),
    );
    await body.findByRole("menuitemradio", {
      name: "30-day average",
      checked: true,
    });
    await userEvent.keyboard("[Escape]");
    await waitFor(() => expect(body.queryByRole("menu")).toBeNull());

    await userEvent.click(
      canvas.getByRole("button", {
        name: /^Barbell Bench Press · Best e1RM\b/,
      }),
    );
    await userEvent.click(
      await body.findByRole("menuitemradio", { name: "Heaviest weight" }),
    );
    const lift = await canvas.findByRole("button", {
      name: /^Barbell Bench Press · Heaviest weight\b/,
    });
    await waitFor(() => expect(body.queryByRole("menu")).toBeNull());
    await userEvent.click(lift);
    await userEvent.click(
      await body.findByRole("menuitem", { name: "Remove from view" }),
    );
    await waitFor(() =>
      expect(
        within(canvas.getByRole("list", { name: "Series" })).getAllByRole(
          "button",
        ),
      ).toHaveLength(2),
    );
  },
});

/** Switching, renaming, duplicating, reordering, and deleting views. */
export const Views = pageStory({
  fixture: withChartViews,
  url: () => "/history/body",
  play: async ({ canvasElement }) => {
    const { canvas, body } = page(canvasElement);
    await canvas.findByRole("img", { name: "Cut: chart" });
    const pick = async (name: string) => {
      await userEvent.click(
        canvas.getByRole("combobox", { name: "Chart view" }),
      );
      await userEvent.click(await body.findByRole("option", { name }));
    };
    const menu = async (item: string) => {
      await userEvent.click(
        canvas.getByRole("button", { name: "View actions" }),
      );
      await userEvent.click(await body.findByRole("menuitem", { name: item }));
    };
    await pick("Arms");
    await expect(
      await canvas.findByRole("img", { name: "Arms: chart" }),
    ).toBeVisible();
    await expect(
      await canvas.findByRole("button", { name: /^Upper arm R\b/ }, TREND),
    ).toBeVisible();

    await menu("Rename");
    const name = await body.findByRole("textbox", { name: "Name" });
    await userEvent.clear(name);
    await userEvent.type(name, "Biceps");
    await userEvent.click(body.getByRole("button", { name: "Save" }));
    await canvas.findByRole("img", { name: "Biceps: chart" });
    await waitFor(() => expect(body.queryByRole("dialog")).toBeNull());

    await menu("Duplicate");
    await canvas.findByRole("img", { name: "Biceps copy: chart" });

    await menu("Reorder views");
    const handle = await body.findByRole("button", { name: "Move Cut" });
    handle.focus();
    await userEvent.keyboard("[Space]");
    await userEvent.keyboard("[ArrowDown]");
    await userEvent.keyboard("[ArrowDown]");
    await userEvent.keyboard("[Space]");
    await userEvent.click(body.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(body.queryByRole("dialog")).toBeNull());
    await userEvent.click(canvas.getByRole("combobox", { name: "Chart view" }));
    await waitFor(() =>
      expect(
        body.getAllByRole("option").map((option) => option.textContent),
      ).toEqual(["Biceps", "Biceps copy", "Cut", "New view"]),
    );
    await userEvent.keyboard("[Escape]");

    // The view after the deleted one takes its place.
    await menu("Delete view");
    await canvas.findByRole("img", { name: "Cut: chart" });
    await userEvent.click(await body.findByRole("button", { name: "Undo" }));
    await pick("Biceps copy");
    await expect(
      await canvas.findByRole("img", { name: "Biceps copy: chart" }),
    ).toBeVisible();
  },
});

/** The chart takes the window; view, mode, period, and the expandable legend work there. */
export const FullScreen = pageStory({
  fixture: withChartViews,
  url: () => "/history/body",
  play: async ({ canvasElement }) => {
    const { canvas, body } = page(canvasElement);
    await canvas.findByRole("img", { name: "Cut: chart" });
    await userEvent.click(canvas.getByRole("button", { name: "Full screen" }));
    const dialog = await body.findByRole("dialog", { name: "Cut" });
    const full = within(dialog);
    const chart = await full.findByRole("img", { name: "Cut: chart" });
    await waitFor(() => expect(chart).toBeVisible());
    await choose(dialog, "Chart mode", "% change");
    await expect(full.getByRole("combobox", { name: "Period" })).toBeVisible();
    const toggle = await full.findByRole(
      "button",
      { name: /Series \(3\)/ },
      TREND,
    );
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(
      within(full.getByRole("list", { name: "Series" })).getByRole("button", {
        name: /^Body weight\b/,
      }),
    ).toHaveTextContent(/%\/mo/);
  },
});

export const FullScreenPc = pageStory({
  fixture: withChartViews,
  url: () => "/history/body",
  viewport: "pc",
  play: async ({ canvasElement }) => {
    const { canvas, body } = page(canvasElement);
    await canvas.findByRole("img", { name: "Cut: chart" });
    await userEvent.click(canvas.getByRole("button", { name: "Full screen" }));
    const full = within(await body.findByRole("dialog", { name: "Cut" }));
    await waitFor(() =>
      expect(
        full.getByRole("button", { name: "Stacked", pressed: true }),
      ).toBeVisible(),
    );
    await expect(
      full.getByRole("button", { name: "All", pressed: true }),
    ).toBeVisible();
  },
});

export const FullScreenNarrowFinnish = pageStory({
  fixture: withChartViews,
  url: () => "/history/body",
  viewport: "phoneNarrow",
  language: "fi",
  play: async ({ canvasElement }) => {
    const { canvas, body } = page(canvasElement);
    await canvas.findByRole("img", { name: "Cut: kaavio" });
    await userEvent.click(canvas.getByRole("button", { name: "Koko näyttö" }));
    const dialog = await body.findByRole("dialog", { name: "Cut" });
    const full = within(dialog);
    const chart = await full.findByRole("img", { name: "Cut: kaavio" });
    await waitFor(() => expect(chart).toBeVisible());
    expect(dialog.scrollWidth).toBeLessThanOrEqual(dialog.clientWidth);
  },
});
