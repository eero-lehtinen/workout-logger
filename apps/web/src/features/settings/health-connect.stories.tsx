import type { Meta } from "@storybook/react-vite";
import type { HealthRecord, HealthType } from "@workout-logger/core";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { setAccountForStory } from "../../lib/account.ts";
import { setHealthSourceForStory } from "../../lib/health-connect.ts";
import type {
  HealthAccess,
  HealthAvailability,
  HealthSource,
} from "../../lib/health-connect-native.ts";
import { empty } from "../../stories/fixtures.ts";
import { pageStory } from "../../stories/page.tsx";

const SCALE = "com.example.scale";
const FITNESS = "com.example.fitness";

const weighIn = (day: number, value: number, source = SCALE): HealthRecord => ({
  id: `${source}-${day}`,
  type: "weight",
  time: Date.UTC(2026, 4, day, 6),
  value,
  source,
  modified: Date.UTC(2026, 4, day, 7),
});

const RECORDS = [
  weighIn(1, 80.5),
  weighIn(8, 80.1),
  weighIn(15, 79.8),
  weighIn(15, 79.9, FITNESS),
];

/** A phone with a scale's app and a fitness app that copies its weigh-ins. */
function fakeHealthConnect(options: {
  status?: HealthAvailability;
  history?: boolean;
  grants?: (types: HealthType[]) => HealthAccess;
}): HealthSource {
  let access: HealthAccess = { types: [], history: false };
  return {
    availability: async () => ({
      status: options.status ?? "available",
      history: true,
    }),
    access: async () => access,
    requestAccess: async ({ types }) => {
      access = options.grants?.(types) ?? {
        types,
        history: options.history ?? true,
      };
      return access;
    },
    readRecords: async ({ type }) => ({
      records: RECORDS.filter((record) => record.type === type),
    }),
    changesToken: async () => ({ token: "token" }),
    changes: async ({ token }) => ({
      expired: false,
      records: [],
      deleted: [],
      token,
      hasMore: false,
    }),
  };
}

const withSource = (source: HealthSource) => () => {
  setHealthSourceForStory(source);
  return () => setHealthSourceForStory(null);
};

export default {
  title: "Screens/Settings/Health Connect",
  // An unknown account is asked for consent, and no story runs the account check.
  beforeEach: () => {
    setAccountForStory({ status: "signed-out", expired: false });
    return () => setAccountForStory({ status: "unknown" });
  },
} satisfies Meta;

const url = () => "/settings";

async function openSheet(canvasElement: HTMLElement, open = "Set up") {
  const canvas = within(canvasElement);
  const body = within(canvasElement.ownerDocument.body);
  await userEvent.click(await canvas.findByRole("button", { name: open }));
  const dialog = await body.findByRole("dialog", { name: "Health Connect" });
  // Its content counts as visible only once the sheet has slid in.
  await waitFor(() => expect(dialog).toBeVisible());
  await waitFor(() =>
    expect(dialog.getAnimations({ subtree: true })).toHaveLength(0),
  );
  return within(dialog);
}

/** Turning a type on asks Health Connect, then imports everything. */
export const Connect = {
  ...pageStory({
    fixture: empty,
    url,
    play: async ({ canvasElement }) => {
      const sheet = await openSheet(canvasElement);
      await userEvent.click(
        await sheet.findByRole("switch", { name: "Body weight" }),
      );
      await expect(
        await sheet.findByText(/: 4 written, 0 removed\./),
      ).toBeVisible();
      await expect(sheet.getByText("3 records")).toBeVisible();

      // The fitness app copies the scale's weigh-ins: off, its row goes.
      await userEvent.click(sheet.getByRole("switch", { name: FITNESS }));
      await expect(
        await sheet.findByText(/: 0 written, 1 removed\./),
      ).toBeVisible();
      await userEvent.click(sheet.getByRole("switch", { name: FITNESS }));
      await expect(
        await sheet.findByText(/: 1 written, 0 removed\./),
      ).toBeVisible();
      await userEvent.click(sheet.getByRole("button", { name: "Import now" }));
      await expect(
        await sheet.findByText(/: 0 written, 0 removed\./),
      ).toBeVisible();
    },
  }),
  beforeEach: withSource(fakeHealthConnect({})),
};

export const ConnectPc = {
  ...pageStory({
    fixture: empty,
    url,
    viewport: "pc",
    play: async ({ canvasElement }) => {
      const sheet = await openSheet(canvasElement);
      await userEvent.click(
        await sheet.findByRole("switch", { name: "Body weight" }),
      );
      await expect(await sheet.findByText("3 records")).toBeVisible();
    },
  }),
  beforeEach: withSource(fakeHealthConnect({})),
};

/** Without history access only the last 30 days are read, and it says so. */
export const NoHistoryFinnish = {
  ...pageStory({
    fixture: empty,
    url,
    language: "fi",
    play: async ({ canvasElement }) => {
      const sheet = await openSheet(canvasElement, "Määritä");
      await userEvent.click(
        await sheet.findByRole("switch", { name: "Kehonpaino" }),
      );
      const note = await sheet.findByText(/Vain viimeiset 30 päivää luetaan/);
      await waitFor(() => expect(note).toBeVisible());
    },
  }),
  beforeEach: withSource(fakeHealthConnect({ history: false })),
};

/** A refused permission leaves the type off and says where to allow it. */
export const Refused = {
  ...pageStory({
    fixture: empty,
    url,
    play: async ({ canvasElement }) => {
      const sheet = await openSheet(canvasElement);
      const body = within(canvasElement.ownerDocument.body);
      const weight = await sheet.findByRole("switch", { name: "Body weight" });
      await userEvent.click(weight);
      await expect(
        await body.findByText("Health Connect didn't allow it"),
      ).toBeVisible();
      await expect(weight).not.toBeChecked();
    },
  }),
  beforeEach: withSource(
    fakeHealthConnect({ grants: () => ({ types: [], history: false }) }),
  ),
};

export const Unavailable = {
  ...pageStory({
    fixture: empty,
    url,
    play: async ({ canvasElement }) => {
      const sheet = await openSheet(canvasElement);
      const text = await sheet.findByText(
        "Health Connect isn't available on this device.",
      );
      // The sheet is still sliding in.
      await waitFor(() => expect(text).toBeVisible());
    },
  }),
  beforeEach: withSource(fakeHealthConnect({ status: "unavailable" })),
};
