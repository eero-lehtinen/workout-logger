import { createSession, device } from "./server.ts";
import { expect, type Page, test } from "./test.ts";

/** `consent`: the session was made without the sign-in row, so it is asked. */
async function logMeasurements(page: Page, consent = false) {
  await page.goto("/history");
  await page.getByRole("button", { name: "Body", exact: true }).click();
  await page.getByRole("button", { name: "Log a measurement" }).click();
  const sheet = page.getByRole("dialog", { name: "Log measurements" });
  await sheet.getByRole("textbox", { name: "Body weight" }).fill("80.4");
  await sheet.getByRole("button", { name: "Add metric" }).click();
  await page.getByRole("button", { name: /^Upper arm/ }).click();
  await sheet.getByRole("textbox", { name: "Upper arm L" }).fill("36.5");
  await sheet.getByRole("textbox", { name: "Upper arm R" }).fill("37");
  const save = sheet.getByRole("button", { name: "Save" });
  if (consent) {
    await expect(save).toBeDisabled();
    await sheet.getByRole("checkbox").check();
  }
  await save.click();
  await expect(page.getByText("Logged 3 measurements")).toBeVisible();
}

async function expectMeasurements(page: Page) {
  await expect(page.getByRole("link", { name: /^Body weight/ })).toContainText(
    "80.4 kg",
  );
  const arm = page.getByRole("link", { name: /^Upper arm/ });
  await expect(arm).toContainText("L 36.5");
  await expect(arm).toContainText("R 37 cm");
}

test("measurements survive a reload, and the History tab reopens on Body", async ({
  page,
}) => {
  await logMeasurements(page);
  await page.reload();
  await expectMeasurements(page);

  await page.getByRole("link", { name: "Today" }).click();
  await page.getByRole("link", { name: "History" }).click();
  await expect(page).toHaveURL(/\/history\/body$/);
  await expectMeasurements(page);

  // A view opened by its URL is remembered like one chosen with the switch.
  await page.goto("/history");
  await expect(page.getByRole("button", { name: "Training" })).toBeVisible();
  await page.getByRole("link", { name: "Today" }).click();
  await page.getByRole("link", { name: "History" }).click();
  await expect(page).toHaveURL(/\/history$/);
  await page.goto("/history/body");
  await expectMeasurements(page);
  await page.getByRole("link", { name: "Today" }).click();
  await page.getByRole("link", { name: "History" }).click();
  await expect(page).toHaveURL(/\/history\/body$/);

  await page.getByRole("link", { name: /^Upper arm/ }).click();
  await expect(page.getByRole("heading", { name: "Upper arm" })).toBeVisible();
  await expect(page.getByRole("rowheader", { name: "L" })).toBeVisible();
  await expect(page.getByRole("rowheader", { name: "R" })).toBeVisible();
});

test("a second device of the account gets the measurements with their sides", async ({
  newProfile,
}) => {
  const { token } = await createSession(`body-${Date.now()}@example.com`);
  const phone = await device(newProfile, token, true);
  await logMeasurements(phone, true);
  await phone.goto("/settings");
  await expect(phone.getByText("Synced just now.")).toBeVisible({
    timeout: 15_000,
  });

  const pc = await device(newProfile, token, false);
  await expect(async () => {
    await pc.goto("/history/body");
    await expect(pc.getByRole("link", { name: /^Upper arm/ })).toBeVisible({
      timeout: 2000,
    });
  }).toPass({ timeout: 20_000 });
  await expectMeasurements(pc);
});
