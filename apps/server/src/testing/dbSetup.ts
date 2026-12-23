// Runs before each *.db.test.ts file: gives it an empty database of its own,
// and a fake Spotify instead of the network
import { randomUUID } from "crypto";

import { connection, disconnect } from "mongoose";
import { afterAll, beforeAll, inject } from "vitest";

import { spotify } from "./spotify";

// Before anything reads the environment (tools/env.ts reads it on import)
process.env.MONGO_ENDPOINT = `${inject("mongoUrl")}/test-${randomUUID()}`;

const realFetch = globalThis.fetch;

beforeAll(async () => {
  const { connect } = await import("../database");
  const models = await import("../database/Models");
  await connect();
  // Unique indexes have to exist before the first insert
  await Promise.all(Object.values(models).map((model) => model.init()));
});

globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.hostname === "127.0.0.1") {
    return realFetch(input, init);
  }
  const answer = spotify.handle({
    method: init?.method ?? "GET",
    url,
    body: typeof init?.body === "string" ? init.body : "",
  });
  return new Response(answer.body, answer);
};

afterAll(async () => {
  await connection.dropDatabase();
  await disconnect();
});
