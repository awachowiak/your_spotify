// Runs after all other tests: the server doesn't ask Spotify again for an hour,
// and the session ends
import { changeSpotify, expect, restartServer, test } from "./fixtures.ts";

test("a used up quota is shown, and the statistics still work", async ({
  page,
}) => {
  await changeSpotify({ isBlocked: true });
  await restartServer();

  await expect(async () => {
    await page.goto("/");
    await expect(page.getByText(/request quota .* is used up/)).toBeVisible();
  }).toPass();
  await expect(
    page.getByRole("link", { name: "Artist 1" }).first(),
  ).toBeVisible();
});

test("logging out", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Account", exact: true }).click();
  await page.getByRole("menuitem", { name: "Log out" }).click();
  await expect(
    page.getByRole("link", { name: "Log in with Spotify" }),
  ).toBeVisible();
});
