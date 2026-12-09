import type { Meta } from "@storybook/react-vite";
import { metricId } from "@workout-logger/exercises";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { setAccountForStory } from "../../lib/account.ts";
import {
  empty,
  inPounds,
  withMeasurements,
  withMeasurementsAndHistory,
} from "../../stories/fixtures.ts";
import { pageStory } from "../../stories/page.tsx";

export default {
  title: "Screens/Body",
  // An unknown account is asked for consent, and no story runs the account check.
  beforeEach: () => {
    setAccountForStory({ status: "signed-out", expired: false });
    return () => setAccountForStory({ status: "unknown" });
  },
} satisfies Meta;

const metricUrl = (key: string) => `/history/body/${metricId(key)}`;

const page = (canvasElement: HTMLElement) => ({
  canvas: within(canvasElement),
  body: within(canvasElement.ownerDocument.body),
});

/** Only metrics with measurements are listed; a sided one shows both sides. */
export const Body = pageStory({
  fixture: withMeasurements,
  url: () => "/history/body",
  play: async ({ canvasElement }) => {
    const { canvas } = page(canvasElement);
    const list = within(canvas.getByRole("list"));
    await expect(list.getAllByRole("link")).toHaveLength(4);
    const arm = list.getByRole("link", { name: /^Upper arm/ });
    await expect(arm).toHaveTextContent("L 36.5");
    await expect(arm).toHaveTextContent("R 37 cm");
    await expect(list.getByRole("link", { name: /^Calf/ })).toHaveTextContent(
      "R 39 cm",
    );
    await expect(list.queryByRole("link", { name: /^Neck/ })).toBeNull();
    await expect(
      canvas.getByRole("img", { name: "Body weight over the period" }),
    ).toBeVisible();
  },
});

export const BodyPc = pageStory({
  fixture: withMeasurements,
  url: () => "/history/body",
  viewport: "pc",
});

export const BodyDark = pageStory({
  fixture: withMeasurements,
  url: () => "/history/body",
  theme: "dark",
});

export const BodyNarrow = pageStory({
  fixture: withMeasurements,
  url: () => "/history/body",
  viewport: "phoneNarrow",
});

export const BodyFinnish = pageStory({
  fixture: withMeasurements,
  url: () => "/history/body",
  language: "fi",
  play: async ({ canvasElement }) => {
    const { canvas } = page(canvasElement);
    await expect(
      canvas.getByRole("button", { name: "Mittaukset", pressed: true }),
    ).toBeVisible();
    await expect(
      canvas.getByRole("link", { name: /^Upper arm/ }),
    ).toHaveTextContent("V 36,5");
    await expect(
      canvas.getByRole("button", { name: "Lisää mittari" }),
    ).toBeVisible();
  },
});

/** Inches and pounds are display only; the fixture stores cm and kg. */
export const BodyInPounds = pageStory({
  fixture: async (db) => {
    await inPounds(db);
    return withMeasurements(db);
  },
  url: () => "/history/body",
  play: async ({ canvasElement }) => {
    const { canvas } = page(canvasElement);
    await expect(
      canvas.getByRole("link", { name: /^Upper arm/ }),
    ).toHaveTextContent("R 14.57 in");
    await expect(
      canvas.getByRole("link", { name: /^Body weight/ }),
    ).toHaveTextContent(/ lb/);
  },
});

/** A first measurement from the empty state, then its undo. */
export const BodyEmpty = pageStory({
  fixture: empty,
  url: () => "/history/body",
  play: async ({ canvasElement }) => {
    const { canvas, body } = page(canvasElement);
    await userEvent.click(
      canvas.getByRole("button", { name: "Log a measurement" }),
    );
    const sheet = await body.findByRole("dialog", {
      name: "Log measurements",
    });
    const save = within(sheet).getByRole("button", { name: "Save" });
    await expect(save).toBeDisabled();
    await userEvent.type(
      within(sheet).getByRole("textbox", { name: "Body weight" }),
      "80.4",
    );
    await userEvent.click(save);
    await expect(
      await canvas.findByRole("link", { name: /^Body weight/ }),
    ).toHaveTextContent("80.4 kg");
    await userEvent.click(await body.findByRole("button", { name: "Undo" }));
    await expect(
      await canvas.findByRole("heading", { name: "No measurements yet" }),
    ).toBeVisible();
  },
});

/**
 * A session signed in before the consent text named measurements is asked
 * once, before its first one is stored.
 */
export const BodyConsent = {
  ...pageStory({
    fixture: empty,
    url: () => "/history/body",
    play: async ({ canvasElement }) => {
      const { canvas, body } = page(canvasElement);
      await userEvent.click(
        canvas.getByRole("button", { name: "Log a measurement" }),
      );
      const sheet = within(
        await body.findByRole("dialog", { name: "Log measurements" }),
      );
      await userEvent.type(
        sheet.getByRole("textbox", { name: "Body weight" }),
        "80",
      );
      const save = sheet.getByRole("button", { name: "Save" });
      await expect(save).toBeDisabled();
      await expect(
        sheet.getByRole("link", { name: "privacy notice" }),
      ).toHaveAttribute("href", "/privacy");
      await userEvent.click(
        sheet.getByRole("checkbox", {
          name: /^I consent to the server storing my body measurements/,
        }),
      );
      await userEvent.click(save);
      await canvas.findByRole("link", { name: /^Body weight/ });

      await userEvent.click(
        canvas.getByRole("button", { name: "Log measurements" }),
      );
      await body.findByRole("dialog", { name: "Log measurements" });
      await expect(body.queryByRole("checkbox")).toBeNull();
    },
  }),
  beforeEach: () => {
    setAccountForStory({
      status: "signed-in",
      user: {
        id: "u1",
        name: "Alice Example",
        email: "alice@example.com",
        image: null,
        role: "user",
      },
      offline: false,
    });
    return () => setAccountForStory({ status: "unknown" });
  },
};

/**
 * One sheet logs several metrics at once. A sided metric has two fields and
 * either can stay empty; "Add metric" brings in one that has no measurements.
 */
export const BodyLogSession = pageStory({
  fixture: withMeasurements,
  url: () => "/history/body",
  play: async ({ canvasElement }) => {
    const { canvas, body } = page(canvasElement);
    await userEvent.click(
      canvas.getByRole("button", { name: "Log measurements" }),
    );
    const sheet = within(
      await body.findByRole("dialog", { name: "Log measurements" }),
    );
    await userEvent.type(sheet.getByRole("textbox", { name: "Waist" }), "83,5");
    await userEvent.type(
      sheet.getByRole("textbox", { name: "Upper arm L" }),
      "36.8",
    );
    await userEvent.click(sheet.getByRole("button", { name: "Add metric" }));
    await userEvent.click(await body.findByRole("button", { name: /^Neck/ }));
    await userEvent.type(
      await body.findByRole("textbox", { name: "Neck" }),
      "39",
    );
    await userEvent.click(body.getByRole("button", { name: "Save" }));
    await expect(await body.findByText("Logged 3 measurements")).toBeVisible();
    const list = within(canvas.getByRole("list"));
    await expect(
      await list.findByRole("link", { name: /^Neck/ }),
    ).toHaveTextContent("39 cm");
    await expect(list.getByRole("link", { name: /^Waist/ })).toHaveTextContent(
      "83.5 cm",
    );
    await expect(
      list.getByRole("link", { name: /^Upper arm/ }),
    ).toHaveTextContent("L 36.8");
    await expect(
      list.getByRole("link", { name: /^Upper arm/ }),
    ).toHaveTextContent("R 37 cm");
  },
});

/** A custom, sided metric made from the picker gets fields right away. */
export const BodyNewMetric = pageStory({
  fixture: withMeasurements,
  url: () => "/history/body",
  play: async ({ canvasElement }) => {
    const { canvas, body } = page(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Add metric" }));
    await userEvent.click(
      await body.findByRole("button", { name: "New metric" }),
    );
    await userEvent.type(
      await body.findByRole("textbox", { name: "Name" }),
      "Wrist",
    );
    await userEvent.click(body.getByRole("switch", { name: "Left and right" }));
    await userEvent.click(body.getByRole("button", { name: "Create" }));
    await userEvent.type(
      await body.findByRole("textbox", { name: "Wrist R" }),
      "17.2",
    );
    await userEvent.click(body.getByRole("button", { name: "Save" }));
    await expect(
      await canvas.findByRole("link", { name: /^Wrist/ }),
    ).toHaveTextContent("R 17.2 cm");
  },
});

/**
 * A metric made and then left without a measurement is in no list; the
 * picker opens it for editing or deleting.
 */
export const BodyUnusedMetric = pageStory({
  fixture: withMeasurements,
  url: () => "/history/body",
  play: async ({ canvasElement }) => {
    const { canvas, body } = page(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Add metric" }));
    await userEvent.click(
      await body.findByRole("button", { name: "New metric" }),
    );
    await userEvent.type(
      await body.findByRole("textbox", { name: "Name" }),
      "Sleep",
    );
    await userEvent.click(body.getByRole("button", { name: "Create" }));
    await body.findByRole("textbox", { name: "Sleep" });
    await userEvent.click(body.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(body.queryByRole("dialog")).toBeNull());
    await userEvent.click(canvas.getByRole("button", { name: "Add metric" }));
    await userEvent.click(
      await body.findByRole("link", { name: "Edit Sleep" }),
    );
    await expect(
      await canvas.findByRole("heading", { name: "Sleep" }),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Edit metric" }));
    await waitFor(() =>
      expect(body.getByRole("textbox", { name: "Name" })).toHaveValue("Sleep"),
    );
  },
});

/** Renaming, and moving a metric past another in the list. */
export const BodyRenameAndReorder = pageStory({
  fixture: withMeasurements,
  url: () => metricUrl("waist"),
  play: async ({ canvasElement }) => {
    const { canvas, body } = page(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Edit metric" }));
    const name = await body.findByRole("textbox", { name: "Name" });
    // The values keep their numbers, so the unit can't change under them.
    await expect(body.queryByRole("combobox", { name: "Unit" })).toBeNull();
    await userEvent.clear(name);
    await userEvent.type(name, "Belly");
    await userEvent.click(body.getByRole("button", { name: "Save" }));
    await canvas.findByRole("heading", { name: "Belly" });
    await userEvent.click(
      canvas.getByRole("link", { name: "Back to measurements" }),
    );

    const names = () =>
      within(canvas.getByRole("list"))
        .getAllByRole("link")
        .map((row) => row.querySelector("p")?.textContent);
    await waitFor(() =>
      expect(names()).toEqual(["Body weight", "Belly", "Upper arm", "Calf"]),
    );
    await userEvent.click(canvas.getByRole("button", { name: "More" }));
    await userEvent.click(
      await body.findByRole("menuitem", { name: "Reorder metrics" }),
    );
    const handle = await body.findByRole("button", { name: "Move Belly" });
    handle.focus();
    await userEvent.keyboard("[Space]");
    await userEvent.keyboard("[ArrowDown]");
    await userEvent.keyboard("[Space]");
    await userEvent.click(body.getByRole("button", { name: "Close" }));
    await waitFor(() =>
      expect(names()).toEqual(["Body weight", "Upper arm", "Belly", "Calf"]),
    );
  },
});

/** The view the device showed last is where the History tab opens. */
export const BodyViewRemembered = pageStory({
  fixture: withMeasurementsAndHistory,
  url: () => "/history",
  play: async ({ canvasElement }) => {
    const { canvas } = page(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Measurements" }));
    await canvas.findByRole("link", { name: /^Body weight/ });
    await userEvent.click(canvas.getByRole("link", { name: "Exercises" }));
    await canvas.findByRole("heading", { name: "Exercises" });
    await userEvent.click(canvas.getByRole("link", { name: "History" }));
    await expect(
      await canvas.findByRole("link", { name: /^Body weight/ }),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Sessions" }));
    await expect(
      await canvas.findByRole("heading", { name: /^June 2026/ }),
    ).toBeVisible();
  },
});

export const Metric = pageStory({
  fixture: withMeasurements,
  url: () => metricUrl("body_weight"),
  play: async ({ canvasElement }) => {
    const { canvas } = page(canvasElement);
    await expect(
      await canvas.findByRole("img", { name: "Body weight" }),
    ).toBeVisible();
    await expect(
      await canvas.findByText(
        /^Trend [-−][\d.,]+ kg per month$/,
        {},
        {
          timeout: 5000,
        },
      ),
    ).toBeVisible();
    await expect(
      canvas.getByRole("heading", { name: "Summary (kg)" }),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "3 mo" }));
    await expect(await canvas.findByText(/^\d+ measurements$/)).toBeVisible();
  },
});

export const MetricPc = pageStory({
  fixture: withMeasurements,
  url: () => metricUrl("body_weight"),
  viewport: "pc",
});

/** A line and a summary row per side. */
export const MetricSided = pageStory({
  fixture: withMeasurements,
  url: () => metricUrl("upper_arm"),
  play: async ({ canvasElement }) => {
    const { canvas } = page(canvasElement);
    const summary = within(canvas.getByRole("table"));
    await expect(summary.getByRole("rowheader", { name: "L" })).toBeVisible();
    await expect(summary.getByRole("rowheader", { name: "R" })).toBeVisible();
    await expect(summary.getAllByRole("cell", { name: "+1.5" })).toHaveLength(
      2,
    );
  },
});

export const MetricSidedPc = pageStory({
  fixture: withMeasurements,
  url: () => metricUrl("upper_arm"),
  viewport: "pc",
});

export const MetricFinnish = pageStory({
  fixture: withMeasurements,
  url: () => metricUrl("upper_arm"),
  language: "fi",
  play: async ({ canvasElement }) => {
    const { canvas } = page(canvasElement);
    await expect(
      canvas.getByRole("heading", { name: "Yhteenveto (cm)" }),
    ).toBeVisible();
    await expect(
      within(canvas.getByRole("table")).getByRole("rowheader", { name: "V" }),
    ).toBeVisible();
  },
});

/** A measurement's value and side are edited, then it is deleted and restored. */
export const MetricEditMeasurement = pageStory({
  fixture: withMeasurements,
  url: () => metricUrl("calf"),
  play: async ({ canvasElement }) => {
    const { canvas, body } = page(canvasElement);
    const rows = () =>
      within(
        canvas
          .getByRole("heading", { name: "Measurements" })
          .closest("section") as HTMLElement,
      ).getAllByRole("button");
    await expect(rows()).toHaveLength(3);
    await userEvent.click(rows()[0] as HTMLElement);
    const sheet = within(
      await body.findByRole("dialog", { name: "Edit measurement" }),
    );
    const value = sheet.getByRole("textbox", { name: "Value (cm)" });
    await expect(value).toHaveValue("39");
    await userEvent.clear(value);
    await userEvent.type(value, "39.4");
    await userEvent.click(sheet.getByRole("button", { name: "Left" }));
    await userEvent.click(sheet.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(rows()[0]).toHaveTextContent("L 39.4 cm"));

    await userEvent.click(rows()[0] as HTMLElement);
    await userEvent.click(
      await body.findByRole("button", { name: "Delete measurement" }),
    );
    await waitFor(() => expect(rows()).toHaveLength(2));
    await userEvent.click(await body.findByRole("button", { name: "Undo" }));
    await waitFor(() => expect(rows()).toHaveLength(3));
    await expect(rows()[0]).toHaveTextContent("L 39.4 cm");
  },
});

/** Archiving hides the metric; Add metric brings it back with its values. */
export const MetricArchive = pageStory({
  fixture: withMeasurements,
  url: () => metricUrl("calf"),
  play: async ({ canvasElement }) => {
    const { canvas, body } = page(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Edit metric" }));
    await userEvent.click(await body.findByRole("button", { name: "Archive" }));
    await canvas.findByRole("link", { name: /^Body weight/ });
    await expect(canvas.queryByRole("link", { name: /^Calf/ })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Add metric" }));
    await userEvent.click(await body.findByRole("button", { name: /^Calf/ }));
    await userEvent.click(await body.findByRole("button", { name: "Close" }));
    await expect(
      await canvas.findByRole("link", { name: /^Calf/ }),
    ).toHaveTextContent("R 39 cm");
  },
});

/** A deleted metric leaves for the Body view; undo brings it back. */
export const MetricDelete = pageStory({
  fixture: withMeasurements,
  url: () => metricUrl("waist"),
  play: async ({ canvasElement }) => {
    const { canvas, body } = page(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Edit metric" }));
    await userEvent.click(
      await body.findByRole("button", { name: "Delete metric" }),
    );
    await canvas.findByRole("link", { name: /^Body weight/ });
    await expect(canvas.queryByRole("link", { name: /^Waist/ })).toBeNull();
    await userEvent.click(await body.findByRole("button", { name: "Undo" }));
    await expect(
      await canvas.findByRole("link", { name: /^Waist/ }),
    ).toBeVisible();
  },
});

export const MetricDeleted = pageStory({
  fixture: empty,
  url: () => "/history/body/00000000-0000-7000-8000-000000000000",
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText("This metric was deleted."),
    ).toBeVisible();
  },
});
