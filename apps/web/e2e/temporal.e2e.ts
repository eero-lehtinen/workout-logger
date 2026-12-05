import { logSet, startWithExercise } from "./helpers.ts";
import { expect, test } from "./test.ts";

// A cached script would skip the route below.
test.use({ serviceWorkers: "block" });

test("runs on the polyfill where the browser has no Temporal", async ({
  page,
  context,
}) => {
  // Every script, so the page and the DB worker both lose it before any of
  // their modules run; once per context, so a chunk loaded later doesn't
  // delete the polyfill.
  const remove =
    "if (!globalThis.noTemporal) { globalThis.noTemporal = true; delete globalThis.Temporal; }";
  await context.route(/\.js$/, async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      body: `${remove}\n${await response.text()}`,
    });
  });

  // The session's day and the history calendar are computed in the worker
  // and in the page.
  await startWithExercise(page, "back squat", /^Back Squat/);
  await logSet(page, "140", "5");
  await page.goto("/history");
  await expect(page.getByRole("heading", { name: "History" })).toBeVisible();
  await expect(
    page.getByRole("link", { name: /^Ad hoc .*1 set/ }),
  ).toBeVisible();

  expect(
    await page.evaluate(() =>
      Function.prototype.toString.call(Temporal.PlainDate),
    ),
  ).not.toContain("[native code]");
});
