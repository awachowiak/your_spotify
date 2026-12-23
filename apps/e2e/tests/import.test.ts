import { expect, test } from "./fixtures.ts";

const play = (ts: string) => ({
  ts,
  ms_played: 100_000,
  spotify_track_uri: "spotify:track:song7x0000000000000000",
  master_metadata_track_name: "Song 7",
  master_metadata_album_artist_name: "Artist 3",
  master_metadata_album_album_name: "Album 3",
  reason_end: "trackdone",
  offline: false,
});

test("an uploaded history shows up in the statistics", async ({ page }) => {
  await page.goto("/settings/account");
  await page
    .getByRole("button", { name: "Extended streaming history" })
    .click();
  await page
    .locator('input[type="file"]')
    .setInputFiles({
      name: "Streaming_History_Audio_2015.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify([
          play("2015-06-01T10:00:00Z"),
          play("2015-06-02T10:00:00Z"),
        ]),
      ),
    });
  await expect(page.getByText("Files look ready to import.")).toBeVisible();
  // Leaving the page before that would stop the upload
  const uploaded = page.waitForResponse("**/import/full-privacy");
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await uploaded;

  // The import leaves time between its requests to Spotify
  test.setTimeout(60_000);
  const progress = page.getByText(/Importing your Spotify history/);
  await page.goto("/");
  await expect(progress).toBeVisible();
  await expect(progress).toBeHidden({ timeout: 40_000 });
  await page.reload();
  await page.getByRole("button", { name: "All time" }).click();
  await expect(page.getByText(/Listening since .* 2015/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Song 7" })).toBeVisible();
});
