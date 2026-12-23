import {
  type Browser,
  expect,
  type Page,
  test as base,
} from "@playwright/test";

import type { FakeState } from "../../server/src/testing/fakeSpotify.ts";
import { compose } from "../docker.ts";

const FAKE_SPOTIFY = "http://127.0.0.1:9180/state";

export const changeSpotify = async (changes: Partial<FakeState>) => {
  await fetch(FAKE_SPOTIFY, { method: "POST", body: JSON.stringify(changes) });
};

// It asks Spotify for new plays right after it has started
export async function restartServer() {
  await compose("restart", "server");
  // Docker still calls it healthy from before the restart
  const isUp = () =>
    fetch("http://127.0.0.1:8180/").then(
      (answer) => answer.ok,
      () => false,
    );
  await expect.poll(isUp, { timeout: 20_000 }).toBe(true);
}

// Spotify's own page, where the user agrees. The browser can't reach the real
// one: this page comes instead of the server's redirect to it.
export async function fakeConsentPage(page: Page) {
  await page.route("**/oauth/spotify", async (route) => {
    const redirect = await route.fetch({ maxRedirects: 0 });
    const headers = redirect.headers();
    const { searchParams } = new URL(headers.location!);
    const back = (code: string) => {
      const url = new URL(searchParams.get("redirect_uri")!);
      url.searchParams.set("code", code);
      url.searchParams.set("state", searchParams.get("state")!);
      return url.toString().replaceAll("&", "&amp;");
    };
    await route.fulfill({
      status: 200,
      // The state the callback is compared with
      headers: { "set-cookie": headers["set-cookie"]! },
      contentType: "text/html",
      body: `<a href="${back("good-code")}">Agree</a>
        <a href="${back("bad-code")}">Agree with a wrong code</a>`,
    });
  });
}

// Another device, not logged in
export const otherBrowser = async (browser: Browser) => {
  const context = await browser.newContext({ storageState: undefined });
  return context.newPage();
};

// Every test fails on errors in the browser console: exceptions, failed
// requests, and what the Content Security Policy blocked
export const test = base.extend<{ consoleErrors: string[] }>({
  consoleErrors: [
    async ({ context }, use) => {
      const errors: string[] = [];
      context.on("console", (message) => {
        if (message.type() === "error") {
          errors.push(message.text());
        }
      });
      context.on("weberror", (error) => {
        errors.push(String(error.error()));
      });
      await use(errors);
      expect(errors).toStrictEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
