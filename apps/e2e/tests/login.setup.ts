import { SESSION_FILE } from "../playwright.config.ts";
import {
  changeSpotify,
  expect,
  fakeConsentPage,
  restartServer,
  test,
} from "./fixtures.ts";

const minutesAgo = (minutes: number) =>
  new Date(Date.now() - minutes * 60_000).toISOString();

test("log in with Spotify", async ({ page, context }) => {
  await changeSpotify({
    // Song 1 to 3 are by Artist 1, 4 to 6 by Artist 2
    plays: [1, 4, 1, 2, 1, 4].map((song, i) => ({
      song,
      playedAt: minutesAgo((i + 1) * 5),
    })),
  });
  await fakeConsentPage(page);

  await page.goto("/");
  await page.getByRole("link", { name: "Log in with Spotify" }).click();
  await page.getByRole("link", { name: "Agree with a wrong code" }).click();
  await expect(page.getByRole("alert")).toContainText("failed");

  await page.getByRole("link", { name: "Log in with Spotify" }).click();
  await page.getByRole("link", { name: "Agree", exact: true }).click();
  await expect(page.getByRole("link", { name: "Overview" })).toBeVisible();

  // The poller starts with the server, otherwise the tests would wait minutes
  // for it. The login has to outlive a restart anyway.
  await page.goto("about:blank");
  await restartServer();
  await expect(async () => {
    await page.goto("/");
    await expect(page.getByText("Artist 1").first()).toBeVisible();
  }).toPass();
  await context.storageState({ path: SESSION_FILE });
});
