import {
  type BrowserContext,
  type BrowserContextOptions,
  test as base,
  devices,
} from "@playwright/test";

export { expect, type Page } from "@playwright/test";

interface Fixtures {
  /**
   * A browser profile of its own, like another device. `desktop` drops the
   * project's phone emulation.
   */
  newProfile(
    options?: BrowserContextOptions & { desktop?: boolean },
  ): Promise<BrowserContext>;
}

/**
 * `test` with contexts that can open the database in every project.
 * WebKit's ordinary contexts are private browsing, which has no OPFS, so
 * there each context is a persistent profile in a browser of its own.
 */
export const test = base.extend<Fixtures>({
  newProfile: async ({ browser, browserName, playwright }, use, testInfo) => {
    const opened: BrowserContext[] = [];
    await use(async ({ desktop, ...options } = {}) => {
      // A device descriptor also names its browser, which isn't an option.
      const { defaultBrowserType: _, ...desktopDevice } =
        devices[browserName === "webkit" ? "Desktop Safari" : "Desktop Chrome"];
      // Playwright fills in the rest from the project's `use`.
      const all = { ...(desktop && desktopDevice), ...options };
      const context =
        browserName === "webkit"
          ? await playwright.webkit.launchPersistentContext(
              testInfo.outputPath(`profile-${opened.length}`),
              all,
            )
          : await browser.newContext(all);
      opened.push(context);
      return context;
    });
    for (const context of opened) await context.close();
  },

  context: async ({ context, browserName, newProfile }, use) => {
    await use(browserName === "webkit" ? await newProfile() : context);
  },
});
