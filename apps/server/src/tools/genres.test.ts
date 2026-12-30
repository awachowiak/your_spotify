import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { fetchGenres } from "./genres";

type Reply = Response | Error;

const json = (data: unknown) => new Response(JSON.stringify(data));
const busy = () => new Response("", { status: 503 });
const artistLink = () => json({ relations: [{ artist: { id: "mb-1" } }] });
const artistGenres = () =>
  json({
    genres: [
      { name: "House", count: 2 },
      { name: "Tropical House", count: 5 },
      { name: "pop", count: 0 },
    ],
  });

// MusicBrainz, answering with the given replies in order
function setup(replies: Reply[]) {
  const fetchMock = vi.fn<typeof fetch>(async () => {
    const next = replies.shift();
    if (!next) {
      throw new Error("Unexpected request: no reply left");
    }
    if (next instanceof Error) {
      throw next;
    }
    return next;
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

// Runs all the waits, and tells how long they took
async function run<T>(promise: Promise<T>) {
  const start = Date.now();
  const settled = promise.then(
    (value) => ({ value, error: undefined }),
    (error: unknown) => ({ value: undefined, error }),
  );
  await vi.runAllTimersAsync();
  return { ...(await settled), ms: Date.now() - start };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "Date"] });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("fetchGenres", () => {
  test("gives the genres with votes, most votes first", async () => {
    setup([artistLink(), artistGenres()]);

    const { value } = await run(fetchGenres("artist"));

    expect(value).toStrictEqual(["tropical house", "house"]);
  });

  test("gives none for an artist MusicBrainz doesn't know", async () => {
    const fetchMock = setup([new Response("", { status: 404 })]);

    const { value } = await run(fetchGenres("artist"));

    expect(value).toStrictEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test("asks again when MusicBrainz is overloaded or can't be reached", async () => {
    const fetchMock = setup([
      busy(),
      new TypeError("fetch failed"),
      artistLink(),
      busy(),
      artistGenres(),
    ]);

    const { value } = await run(fetchGenres("artist"));

    expect(value).toStrictEqual(["tropical house", "house"]);
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  test("waits longer after each failure, then gives up", async () => {
    vi.spyOn(Math, "random").mockReturnValue(1);
    const fetchMock = setup(Array.from({ length: 20 }, busy));

    const { error, ms } = await run(fetchGenres("artist"));

    expect(error).toStrictEqual(new Error("MusicBrainz answered 503"));
    expect(fetchMock).toHaveBeenCalledTimes(8);
    // 5, 10, 20, 40 and 3 x 60 seconds, and the interval after each request
    expect(ms).toBe(255_000 + 8 * 1100);
  });

  test("spreads its tries at random", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    setup([busy(), artistLink(), artistGenres()]);

    const { ms } = await run(fetchGenres("artist"));

    expect(ms).toBe(2500 + 3 * 1100);
  });
});
