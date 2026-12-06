import type { Meta } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { setAccountForStory } from "../../../lib/account.ts";
import { empty, withMeasurements } from "../../../stories/fixtures.ts";
import { pageStory } from "../../../stories/page.tsx";

export default {
  title: "Screens/Body/Import",
  // An unknown account is asked for consent, and no story runs the account check.
  beforeEach: () => {
    setAccountForStory({ status: "signed-out", expired: false });
    return () => setAccountForStory({ status: "unknown" });
  },
} satisfies Meta;

const url = () => "/history/body/import";

const WIDE = `Date,Weight (kg),Waist (cm),Left Bicep (cm),Right Bicep (cm),Resting HR,Notes
2026-03-01,80.5,84,36.5,37,58,
2026-03-08,80.1,83.5,36.5,37,57,after a rest week
2026-03-15,79.8,83,,37.5,56,
2026-03-22,79.6,82.5,37,37.5,57,`;

const LONG_FI = `pvm;mittari;arvo;puoli
1.3.2026;Paino;80,5;
1.3.2026;Olkavarsi;36,5;vasen
1.3.2026;Olkavarsi;37;oikea
8.3.2026;Paino;80,1;
8.3.2026;Vyötärö;83,5;
8.3.2026;Syke;57;`;

const BROKEN = `date,weight,waist
2026-03-01,80.5,84
2026-03-01,80.7,
soon,80.1,83.5
2026-03-15,heavy,83
2026-02-30,79.9,
2026-03-22,79.6,82.5`;

async function paste(canvasElement: HTMLElement, text: string, read: string) {
  const canvas = within(canvasElement);
  await userEvent.click(await canvas.findByRole("textbox"));
  await userEvent.paste(text);
  await userEvent.click(canvas.getByRole("button", { name: read }));
  return canvas;
}

export const Start = pageStory({ fixture: empty, url });

export const StartPc = pageStory({ fixture: empty, url, viewport: "pc" });

/** A header row alone isn't a file to import. */
export const Unreadable = pageStory({
  fixture: empty,
  url,
  play: async ({ canvasElement }) => {
    const canvas = await paste(canvasElement, "date,weight", "Read the text");
    await expect(canvas.getByRole("alert")).toHaveTextContent(
      "Only a header row was found.",
    );
  },
});

/**
 * One column per metric: the headers pick the metrics, their sides and
 * units, and a column nothing matches is left out until it gets a metric.
 */
export const Wide = pageStory({
  fixture: empty,
  url,
  play: async ({ canvasElement }) => {
    const canvas = await paste(canvasElement, WIDE, "Read the text");
    const body = within(canvasElement.ownerDocument.body);
    const role = (name: string) =>
      canvas.getByRole("combobox", { name: `${name}: what it holds` });
    await expect(role("Date")).toHaveTextContent("Date");
    await expect(role("Weight (kg)")).toHaveTextContent("Body weight");
    await expect(role("Left Bicep (cm)")).toHaveTextContent("Upper arm");
    await expect(
      canvas.getByRole("combobox", { name: "Left Bicep (cm): side" }),
    ).toHaveTextContent("Left");
    await expect(role("Resting HR")).toHaveTextContent("Don't import");
    await expect(role("Notes")).toHaveTextContent("Note");
    await expect(await canvas.findByText("15 new measurements")).toBeVisible();

    await userEvent.click(role("Resting HR"));
    await userEvent.click(
      await body.findByRole("option", { name: "New metric" }),
    );
    await expect(
      await canvas.findByRole("heading", { name: "New metrics" }),
    ).toBeVisible();
    await expect(canvas.getByRole("textbox", { name: "Name" })).toHaveValue(
      "Resting HR",
    );
    await expect(await canvas.findByText("19 new measurements")).toBeVisible();
  },
});

export const WidePc = pageStory({
  fixture: empty,
  url,
  viewport: "pc",
  play: async ({ canvasElement }) => {
    const canvas = await paste(canvasElement, WIDE, "Read the text");
    await expect(await canvas.findByText("15 new measurements")).toBeVisible();
  },
});

export const WideDark = pageStory({
  fixture: empty,
  url,
  theme: "dark",
  play: async ({ canvasElement }) => {
    const canvas = await paste(canvasElement, WIDE, "Read the text");
    await expect(await canvas.findByText("15 new measurements")).toBeVisible();
  },
});

/** Importing lands on the Body view with the metrics listed. */
export const Imported = pageStory({
  fixture: empty,
  url,
  play: async ({ canvasElement }) => {
    const canvas = await paste(canvasElement, WIDE, "Read the text");
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await canvas.findByRole("button", { name: "Import 15 measurements" }),
    );
    await expect(
      await canvas.findByRole("link", { name: /^Body weight/ }),
    ).toHaveTextContent("79.6 kg");
    await expect(
      canvas.getByRole("link", { name: /^Upper arm/ }),
    ).toHaveTextContent("L 37");
    await expect(
      await body.findByText("Imported 15 measurements"),
    ).toBeVisible();
  },
});

/**
 * A row per value, in Finnish, with semicolons, decimal commas, and a side
 * column.
 */
export const LongFinnish = pageStory({
  fixture: empty,
  url,
  language: "fi",
  play: async ({ canvasElement }) => {
    const canvas = await paste(canvasElement, LONG_FI, "Lue teksti");
    await expect(
      canvas.getByRole("combobox", { name: "Paino: mittari" }),
    ).toHaveTextContent("Body weight");
    await expect(
      canvas.getByRole("combobox", { name: "Syke: mittari" }),
    ).toHaveTextContent("Älä tuo");
    await expect(
      canvas.getByRole("combobox", {
        name: "Olkavarsi: puoli, kun rivillä ei ole sitä",
      }),
    ).toHaveTextContent("Ei puolta");
    await expect(await canvas.findByText("5 uutta mittausta")).toBeVisible();
  },
});

/** Dates that fit day-first and month-first: the order is asked. */
export const DateOrder = pageStory({
  fixture: empty,
  url,
  play: async ({ canvasElement }) => {
    const canvas = await paste(
      canvasElement,
      "date,weight\n3/1/2026,80.5\n4/2/2026,80.1",
      "Read the text",
    );
    await expect(
      canvas.getByRole("button", { name: "Day first", pressed: true }),
    ).toBeVisible();
    await expect(
      canvas.getByText(/3\/1\/2026 is read as .*Jan.*2026/),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Month first" }));
    await expect(
      await canvas.findByText(/3\/1\/2026 is read as .*Mar.*2026/),
    ).toBeVisible();
  },
});

/** Lines that can't be read are listed and left out; the rest import. */
export const Broken = pageStory({
  fixture: empty,
  url,
  play: async ({ canvasElement }) => {
    const canvas = await paste(canvasElement, BROKEN, "Read the text");
    await expect(await canvas.findByText("5 new measurements")).toBeVisible();
    await expect(await canvas.findByText("4 that can't be read")).toBeVisible();
    await expect(
      await canvas.findByText("Line 4: the date soon"),
    ).toBeVisible();
    await expect(
      await canvas.findByText("Line 5: the value heavy"),
    ).toBeVisible();
    await expect(
      canvas.getByText("Line 2: a later line has the same metric and time"),
    ).toBeVisible();
  },
});

/** A file whose metric is archived or new to the list still finds it. */
export const IntoExisting = pageStory({
  fixture: withMeasurements,
  url,
  viewport: "pc",
  play: async ({ canvasElement }) => {
    const canvas = await paste(
      canvasElement,
      "date\tweight (lb)\n3/1/2026\t177.5\n3/14/2026\t176",
      "Read the text",
    );
    await expect(
      canvas.getByRole("combobox", { name: "weight (lb): unit in the file" }),
    ).toHaveTextContent("lb");
    await expect(await canvas.findByText("2 new measurements")).toBeVisible();
  },
});
