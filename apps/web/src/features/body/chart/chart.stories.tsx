import type { Meta } from "@storybook/react-vite";
import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
import { setAccountForStory } from "../../../lib/account.ts";
import {
  withChartViews,
  withMeasurementsAndHistory,
} from "../../../stories/fixtures.ts";
import { pageStory } from "../../../stories/page.tsx";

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
    const chips = within(canvas.getByRole("list", { name: "Series" }));
    await expect(
      chips.getByRole("button", { name: "Body weight: options" }),
    ).toBeVisible();
    await expect(
      chips.getByRole("button", {
        name: "Barbell Bench Press · Best e1RM: options",
      }),
    ).toBeVisible();
    await expect(
      await canvas.findByText(
        /^Body weight [-−][\d.,]+ kg per month, Waist [-−][\d.,]+ cm per month, Barbell Bench Press · Best e1RM \+[\d.,]+ kg per month$/,
        {},
        TREND,
      ),
    ).toBeVisible();
  },
});

export const StackedPc = pageStory({
  fixture: withChartViews,
  url: () => "/history/body",
  viewport: "pc",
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
      canvas.getByRole("button", { name: "Oma asteikko" }),
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Muutos %" }),
    ).toBeVisible();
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
      canvas.getByRole("button", { name: "Oma asteikko" }),
    ).toBeVisible();
    const scroller = canvasElement.querySelector<HTMLElement>(
      "[data-scroll-restoration-id]",
    );
    expect(scroller?.scrollWidth).toBeLessThanOrEqual(
      scroller?.clientWidth ?? 0,
    );
  },
});

/** Each series spans its own min–max in view; real ranges are listed below. */
export const Scaled = pageStory({
  fixture: withChartViews,
  url: () => "/history/body",
  play: async ({ canvasElement }) => {
    const { canvas } = page(canvasElement);
    await canvas.findByRole("img", { name: "Cut: chart" });
    await userEvent.click(canvas.getByRole("button", { name: "Own scale" }));
    const scales = await canvas.findByRole(
      "list",
      { name: "Series scales" },
      TREND,
    );
    await expect(within(scales).getByText(/Body weight/)).toBeVisible();
    await expect(
      within(scales).getByText(/Barbell Bench Press · Best e1RM/),
    ).toBeVisible();
    await expect(
      await canvas.findByText(
        /^Body weight [-−][\d.,]+ kg per month, Waist [-−][\d.,]+ cm per month, Barbell Bench Press · Best e1RM \+[\d.,]+ kg per month$/,
        {},
        TREND,
      ),
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Own scale", pressed: true }),
    ).toBeVisible();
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
    await canvas.findByRole("list", { name: "Series scales" }, TREND);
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
    const stackedHandle = await canvas.findByRole("separator", {
      name: "Resize Cut: chart",
    });
    const stackedInitial = Number(stackedHandle.getAttribute("aria-valuenow"));
    fireEvent.pointerDown(stackedHandle, { pointerId: 1, clientY: 100 });
    fireEvent.pointerMove(stackedHandle, { pointerId: 1, clientY: 190 });
    fireEvent.pointerUp(stackedHandle, { pointerId: 1, clientY: 190 });
    await waitFor(() =>
      expect(Number(stackedHandle.getAttribute("aria-valuenow"))).toBe(
        stackedInitial + 90,
      ),
    );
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
    await userEvent.click(canvas.getByRole("button", { name: "% change" }));
    await expect(
      await canvas.findByText(
        /^Body weight [-−][\d.,]+ % per month, Waist [-−][\d.,]+ % per month, Barbell Bench Press · Best e1RM \+[\d.,]+ % per month$/,
        {},
        TREND,
      ),
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "% change", pressed: true }),
    ).toBeVisible();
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
    await canvas.findByText(/% per month/, {}, TREND);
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
        name: "Barbell Bench Press · Best e1RM: options",
      }),
    ).toBeVisible();
    // Body weight starts with a week's average, a lift with none.
    await userEvent.click(
      canvas.getByRole("button", { name: "Body weight: options" }),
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
      canvas.getByRole("button", { name: "Waist: options" }),
    );
    await userEvent.click(
      await body.findByRole("menuitemradio", { name: "30-day average" }),
    );
    await waitFor(() => expect(body.queryByRole("menu")).toBeNull());
    await userEvent.click(
      canvas.getByRole("button", { name: "Waist: options" }),
    );
    await body.findByRole("menuitemradio", {
      name: "30-day average",
      checked: true,
    });
    await userEvent.keyboard("[Escape]");
    await waitFor(() => expect(body.queryByRole("menu")).toBeNull());

    await userEvent.click(
      canvas.getByRole("button", {
        name: "Barbell Bench Press · Best e1RM: options",
      }),
    );
    await userEvent.click(
      await body.findByRole("menuitemradio", { name: "Heaviest weight" }),
    );
    const lift = await canvas.findByRole("button", {
      name: "Barbell Bench Press · Heaviest weight: options",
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
          { name: /: options$/ },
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
      canvas.getByRole("button", { name: "Upper arm R: options" }),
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

/** The chart takes the window; its chips and mode still work there. */
export const FullScreen = pageStory({
  fixture: withChartViews,
  url: () => "/history/body",
  play: async ({ canvasElement }) => {
    const { canvas, body } = page(canvasElement);
    await canvas.findByRole("img", { name: "Cut: chart" });
    await userEvent.click(canvas.getByRole("button", { name: "Full screen" }));
    const full = within(await body.findByRole("dialog", { name: "Cut" }));
    const chart = await full.findByRole("img", { name: "Cut: chart" });
    await waitFor(() => expect(chart).toBeVisible());
    await userEvent.click(full.getByRole("button", { name: "% change" }));
    await full.findByText(/% per month/, {}, TREND);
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
    await body.findByRole("dialog", { name: "Cut" });
  },
});
