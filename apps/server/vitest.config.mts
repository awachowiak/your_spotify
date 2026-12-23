import { configDefaults, defineConfig } from "vitest/config";

// src/tools/env.ts exits without these, and any import chain reaching it
// would fail the test file. Dummy values: tests never contact anything.
const env = {
  CLIENT_ENDPOINT: "http://localhost:3000",
  API_ENDPOINT: "http://localhost:8080",
  SPOTIFY_PUBLIC: "test",
  SPOTIFY_SECRET: "test",
  // Vitest's own "test" is no value env.ts accepts
  NODE_ENV: "development",
  // Tests trigger warnings on purpose (rate limits, for instance)
  LOG_LEVEL: "error",
  // The default, pinned so a value set in the shell changes no test
  SPOTIFY_API_DELAY_MS: "2000",
};

const dbTests = "src/**/*.db.test.ts";

const unitTests = {
  env,
  exclude: [...configDefaults.exclude, dbTests],
  // Undo vi.stubGlobal and vi.spyOn before each test, so no test sees
  // another one's stubs
  unstubGlobals: true,
  restoreMocks: true,
};

// pnpm test:db: against a real MongoDB in Docker, the oldest supported version
// and a current one
const dbProjects = ["4.4", "8"].map((mongoVersion) => ({
  test: {
    name: `mongo ${mongoVersion}`,
    include: [dbTests],
    // Requests to the fake Spotify don't have to be spaced
    env: { ...env, SPOTIFY_API_DELAY_MS: "0" },
    provide: { mongoVersion },
    globalSetup: "./src/testing/mongo.ts",
    setupFiles: "./src/testing/dbSetup.ts",
    unstubGlobals: true,
    restoreMocks: true,
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
}));

export default defineConfig(({ mode }) => ({
  test: {
    ...(mode === "db" ? { projects: dbProjects } : unitTests),
    // pnpm coverage: list untested files too, not only those tests import
    coverage: {
      include: ["src/**/*.ts"],
      exclude: ["src/testing/**", "**/*.test.ts"],
    },
  },
}));
