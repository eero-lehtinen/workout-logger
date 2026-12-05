import { logSet, startWithExercise } from "./helpers.ts";
import { expect, type Page, test } from "./test.ts";

declare global {
  interface Window {
    audioContexts: AudioContext[];
    soundsStarted: number;
  }
}

const REST_SECONDS = 3;

/** Logs a set with a rest of `REST_SECONDS`, counting the sounds played. */
async function startShortRest(page: Page) {
  await page.addInitScript(() => {
    window.audioContexts = [];
    window.soundsStarted = 0;
    const Native = window.AudioContext;
    window.AudioContext = class extends Native {
      constructor(options?: AudioContextOptions) {
        super(options);
        window.audioContexts.push(this);
      }
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      window.soundsStarted++;
      start.apply(this, args);
    };
  });

  await page.goto("/settings");
  const restTime = page.getByLabel("Rest time", { exact: true });
  // A navigation right after the edit can leave before the worker has
  // saved it, and nothing on the page shows the save.
  await expect(async () => {
    await restTime.fill(`0:0${REST_SECONDS}`);
    await restTime.blur();
    await page.waitForTimeout(250);
    await page.reload();
    await expect(restTime).toHaveValue(`0:0${REST_SECONDS}`, { timeout: 1000 });
  }).toPass();
  await startWithExercise(page, "back squat", /^Back Squat/);
  await logSet(page, "140", "5");
  await expect(page.getByText(/^Rest/).first()).toBeVisible();
}

/**
 * What iOS does to a page in the background; the context then stays stopped
 * when the page returns.
 */
function interruptAudio(page: Page) {
  return page.evaluate(() =>
    Promise.all(window.audioContexts.map((audio) => audio.suspend())),
  );
}

function soundsStarted(page: Page) {
  return page.evaluate(() => window.soundsStarted);
}

function setVisibility(page: Page, state: DocumentVisibilityState) {
  return page.evaluate((state) => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => state,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  }, state);
}

test("the rest alert sounds after the browser interrupted the audio", async ({
  page,
}) => {
  await startShortRest(page);
  await interruptAudio(page);
  expect(await soundsStarted(page)).toBe(0);

  await expect.poll(() => soundsStarted(page), { timeout: 10_000 }).toBe(1);
});

test("a dismissed rest doesn't sound once the audio resumes", async ({
  page,
}) => {
  await startShortRest(page);
  await interruptAudio(page);
  await page.evaluate(() => {
    for (const audio of window.audioContexts) {
      const resume = audio.resume.bind(audio);
      audio.resume = () =>
        new Promise((resolve) => setTimeout(resolve, 1500)).then(resume);
    }
  });

  await expect(page.getByText("Rest over").first()).toBeVisible({
    timeout: 10_000,
  });
  await page.getByRole("button", { name: "Dismiss" }).first().click();
  await page.waitForTimeout(2500);
  expect(await soundsStarted(page)).toBe(0);
});

test("a rest that ends while the page is hidden without audio alerts on return", async ({
  page,
}) => {
  await startShortRest(page);
  await interruptAudio(page);
  await setVisibility(page, "hidden");

  await page.waitForTimeout(REST_SECONDS * 1000 + 1000);
  expect(await soundsStarted(page)).toBe(0);

  await setVisibility(page, "visible");
  await expect.poll(() => soundsStarted(page)).toBe(1);
});
