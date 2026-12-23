import { defineConfig } from "@playwright/test";

export const SESSION_FILE = "test-results/session.json";

export default defineConfig({
  testDir: "tests",
  globalSetup: "./globalSetup.ts",
  // One server, and the tests change what it stores
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  timeout: 30_000,
  expect: { timeout: 5_000 },
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:3100",
    // The installed Chrome, nothing has to be downloaded
    channel: "chrome",
    // Nothing outside this machine
    launchOptions: {
      args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
    },
    timezoneId: "Europe/Warsaw",
    locale: "en-GB",
    viewport: { width: 1400, height: 900 },
    actionTimeout: 5_000,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "log in", testMatch: "login.setup.ts" },
    {
      name: "app",
      testMatch: "*.test.ts",
      dependencies: ["log in"],
      use: { storageState: SESSION_FILE },
    },
    {
      name: "last",
      testMatch: "last.ts",
      dependencies: ["app"],
      use: { storageState: SESSION_FILE },
    },
  ],
});
