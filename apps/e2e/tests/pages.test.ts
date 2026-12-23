import { expect, test } from "./fixtures.ts";

test("every page of the menu opens", async ({ page }) => {
  await page.goto("/");
  const menu = page.getByRole("navigation");
  await expect(menu.getByRole("link", { name: "Overview" })).toBeVisible();
  const links = await menu
    .getByRole("link")
    .evaluateAll((all) => all.map((link) => link.getAttribute("href")!));
  expect(links.length).toBeGreaterThan(8);

  for (const link of links) {
    await menu.locator(`a[href="${link}"]`).click();
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
});

test("the overview shows what was played", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "All time" }).click();

  await expect(page.getByText("Your top artist of all time")).toContainText(
    "4 plays",
  );
  await expect(page.getByRole("link", { name: "Song 1" })).toBeVisible();
  await expect(page.locator(".recharts-surface").first()).toBeVisible();
});

test("the search finds a song and opens its page", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Search" }).click();
  await page.keyboard.type("Song 4");
  await page.getByRole("button", { name: "Song 4 Artist 2" }).click();

  await expect(page).toHaveURL(/\/song\/song4x/);
  await expect(page.getByText("Released 1 May 1992")).toBeVisible();
});

test("the dark theme stays after a reload", async ({ page }) => {
  const background = () =>
    page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.goto("/settings/account");
  await page.getByRole("button", { name: "Light" }).click();
  await expect.poll(background).not.toBe("rgba(0, 0, 0, 0)");
  const light = await background();

  await page.getByRole("button", { name: "Dark" }).click();
  await expect.poll(background).not.toBe(light);
  const dark = await background();
  await page.reload();
  await expect.poll(background).toBe(dark);
});

test("snow falls until it is turned off", async ({ page }) => {
  await page.goto("/settings/account");
  const snow = page.locator(".page-hero canvas");
  await expect(snow).not.toHaveCount(0);

  const saved = page.waitForResponse(
    (answer) => answer.url().endsWith("/settings") && answer.ok(),
  );
  await page.getByRole("button", { name: "Off", exact: true }).click();
  await saved;
  await expect(snow).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("Atmosphere")).toBeVisible();
  await expect(snow).toHaveCount(0);
});
