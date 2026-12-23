import { expect, otherBrowser, test } from "./fixtures.ts";

test("a share link shows the statistics to a guest, until it is revoked", async ({
  page,
  browser,
}) => {
  await page.goto("/settings/account");
  await page.getByRole("button", { name: "Generate share link" }).click();
  const link = await page.getByText(/\?token=/).innerText();

  const guest = await otherBrowser(browser);
  await guest.goto(link);
  await expect(guest.getByText("You are viewing as guest.")).toBeVisible();
  await expect(
    guest.getByRole("link", { name: "Artist 1" }).first(),
  ).toBeVisible();
  await guest.getByRole("button", { name: "Account" }).click();
  await guest.getByRole("menuitem", { name: "Settings" }).click();
  // Only how the pages look on this device, nothing of the account
  await expect(guest.getByRole("heading", { level: 2 })).toHaveText([
    "Appearance",
  ]);

  await page.getByRole("button", { name: "Revoke link" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Revoke link" })
    .click();
  await expect(page.getByText("No share link active")).toBeVisible();
  await guest.goto(link);
  await expect(
    guest.getByRole("link", { name: "Log in with Spotify" }),
  ).toBeVisible();
});
