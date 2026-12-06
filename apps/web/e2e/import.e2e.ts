import { expect, type Page, test } from "./test.ts";

const FILE = `Date,Weight (kg),Left Bicep (cm),Right Bicep (cm),Notes
2026-03-01,80.5,36.5,37,
2026-03-08,80.1,36.5,37,after a rest week
2026-03-15,79.8,,37.5,
`;

async function choose(page: Page, name: string, content: string) {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Choose a file" }).click();
  await (await chooser).setFiles({
    name,
    mimeType: "text/csv",
    buffer: Buffer.from(content),
  });
}

test("a file's measurements import once, and a corrected file updates them", async ({
  page,
}) => {
  await page.goto("/history/body");
  await page.getByRole("link", { name: "Import from a file" }).click();
  await choose(page, "tape.csv", FILE);
  await expect(page.getByText("tape.csv")).toBeVisible();
  await page.getByRole("button", { name: "Import 8 measurements" }).click();
  await expect(page).toHaveURL(/\/history\/body$/);
  await expect(page.getByRole("link", { name: /^Body weight/ })).toContainText(
    "79.8 kg",
  );
  const arm = page.getByRole("link", { name: /^Upper arm/ });
  await expect(arm).toContainText("L 36.5");
  await expect(arm).toContainText("R 37.5 cm");

  await page.reload();
  await expect(arm).toContainText("R 37.5 cm");

  // The same file again writes nothing.
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Import from a file" }).click();
  await choose(page, "tape.csv", FILE);
  await expect(page.getByText("8 already here")).toBeVisible();
  await expect(
    page.getByText("Everything in the file is already here."),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Import 0 measurements" }),
  ).toBeDisabled();

  await page.getByRole("button", { name: "Choose another" }).click();
  await choose(page, "tape.csv", FILE.replace("79.8", "79.5"));
  await expect(page.getByText("1 with a changed value")).toBeVisible();
  await expect(page.getByText("7 already here")).toBeVisible();
  await page.getByRole("button", { name: "Import 1 measurement" }).click();
  const weight = page.getByRole("link", { name: /^Body weight/ });
  await expect(weight).toContainText("79.5 kg");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(weight).toContainText("79.8 kg");
  await weight.click();
  await expect(page.getByText("3 measurements")).toBeVisible();
});

test("a file of the largest size imports and undoes", async ({ page }) => {
  test.slow();
  const start = Date.UTC(2015, 0, 1, 6);
  const lines = ["datetime,weight"];
  for (let i = 0; i < 20_000; i++) {
    const at = new Date(start + i * 4 * 3_600_000).toISOString();
    lines.push(`${at},${(70 + (i % 200) / 10).toFixed(1)}`);
  }
  await page.goto("/history/body/import");
  await choose(page, "scale.csv", lines.join("\n"));
  const submit = page.getByRole("button", {
    name: "Import 20000 measurements",
  });
  await expect(submit).toBeVisible({ timeout: 30_000 });
  const before = Date.now();
  await submit.click();
  const undo = page.getByRole("button", { name: "Undo" });
  await expect(undo).toBeVisible({ timeout: 120_000 });
  const imported = Date.now();
  await expect(page.getByRole("link", { name: /^Body weight/ })).toBeVisible();
  await undo.click();
  await expect(page.getByText("No measurements yet")).toBeVisible({
    timeout: 120_000,
  });
  console.log(
    `import of 20000 rows: ${imported - before} ms, undo: ${Date.now() - imported} ms`,
  );
});
