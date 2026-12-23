import type { Page } from "@playwright/test";

import { changeSpotify, expect, restartServer, test } from "./fixtures.ts";

// What disappears, if only for a moment
const countRemoved = (page: Page) =>
  page.evaluateHandle(() => {
    const changes = { rows: 0 };
    new MutationObserver((mutations) => {
      changes.rows += mutations
        .flatMap((change) => [...change.removedNodes])
        // A chart swaps its line when it has drawn it
        .filter((node) => !(node instanceof SVGGElement)).length;
    }).observe(document.querySelector("#root")!, {
      childList: true,
      subtree: true,
    });
    return changes;
  });

test("new listens show up without a reload", async ({ page }) => {
  await page.clock.install();
  await page.goto("/history");
  const rows = page.getByRole("link", { name: /^Song \d$/ });
  await expect(page.getByRole("link", { name: "Song 6" })).toHaveCount(0);
  await expect(rows.first()).toBeVisible();

  // Played after the page was opened, so not in the period it asked for
  const now = Date.now();
  await page.clock.pauseAt(now + 1000);
  await changeSpotify({
    plays: [{ song: 6, playedAt: new Date(now + 500).toISOString() }],
  });
  await restartServer();

  let lists = 0;
  page.on("request", (request) => {
    lists += request.url().includes("/gethistory?number=20") ? 1 : 0;
  });
  // In the list of the open page, and in the header
  await page.clock.runFor(90_000);
  await expect(page.getByRole("link", { name: "Song 6" })).toHaveCount(2);
  expect(lists).toBeGreaterThan(0);

  // Nothing new for a long time: the rows stay
  const removed = await countRemoved(page);
  const before = lists;
  for (let minute = 0; minute < 8; minute += 1) {
    await page.clock.runFor(61_000);
    await page.waitForLoadState("networkidle");
  }
  expect(lists).toBeGreaterThan(before + 5);
  expect(await removed.evaluate((changes) => changes.rows)).toBe(0);

  // Pages opened later ask for the current time as well
  await page.getByRole("link", { name: "Overview" }).click();
  await page.clock.runFor(1000);
  await expect(
    page.getByRole("link", { name: "Song 6" }).first(),
  ).toBeVisible();

  await page.waitForLoadState("networkidle");
  await page.clock.runFor(5000);
  const blinked = await countRemoved(page);
  await page.clock.runFor(90_000);
  await page.waitForLoadState("networkidle");
  await page.clock.runFor(1000);
  expect(await blinked.evaluate((changes) => changes.rows)).toBe(0);
});
