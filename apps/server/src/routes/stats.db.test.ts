import { beforeAll, describe, expect, test } from "vitest";

import type { User } from "../database/schemas/user";
import { addUser, callApi, useApi } from "../testing/api";
import { albumId, artistId, songId } from "../testing/fakeSpotify";
import { addListens } from "../testing/listens";
import { router as spotifyRouter } from "./spotify";

useApi();

let user: User;
let other: User;

const PERIOD = "start=2026-03-01T00:00:00Z&end=2026-04-30T00:00:00Z";

beforeAll(async () => {
  user = await addUser("user", {
    admin: true,
    publicToken: "share",
    settings: {
      timezone: "Europe/Warsaw",
      dateFormat: "default",
    } as User["settings"],
  });
  other = await addUser("other");
  // Songs 1 to 3 are by artist 1 (album of 1991), 4 by artist 2 (1992)
  await addListens(user._id, [
    { song: 1, at: "2026-03-01T10:00:00Z" },
    { song: 1, at: "2026-03-02T10:00:00Z" },
    { song: 2, at: "2026-03-02T10:04:00Z" },
    { song: 4, at: "2026-03-02T10:08:00Z" },
    // Already the next day in Warsaw, in summer time
    { song: 1, at: "2026-04-02T22:30:00Z" },
    { song: 4, at: "2026-04-05T10:08:00Z" },
  ]);
  await addListens(other._id, [
    { song: 4, at: "2026-03-10T10:00:00Z" },
    { song: 7, at: "2026-03-10T11:00:00Z" },
  ]);
});

const get = async (path: string) => {
  const { status, data } = await callApi("GET", path, { as: user });
  expect([path, status]).toStrictEqual([path, 200]);
  return data;
};

const playsOf = (rows: { _id: string; count: number }[]) =>
  rows.map((row) => [row._id, row.count]);

describe("the numbers are right", () => {
  test("top lists", async () => {
    expect(
      playsOf(await get(`/spotify/top/songs?nb=2&${PERIOD}`)),
    ).toStrictEqual([
      [songId(1), 3],
      [songId(4), 2],
    ]);
    expect(
      playsOf(await get(`/spotify/top/songs?nb=2&offset=2&${PERIOD}`)),
    ).toStrictEqual([[songId(2), 1]]);
    expect(
      playsOf(await get(`/spotify/top/artists?nb=5&${PERIOD}`)),
    ).toStrictEqual([
      [artistId(1), 4],
      [artistId(2), 2],
    ]);
    expect(
      playsOf(await get(`/spotify/top/albums?nb=5&${PERIOD}`)),
    ).toStrictEqual([
      [albumId(1), 4],
      [albumId(2), 2],
    ]);
  });

  test("overview", async () => {
    expect(await get(`/spotify/overview?${PERIOD}`)).toMatchObject({
      plays: 6,
      durationMs: 3 * 181_000 + 182_000 + 2 * 184_000,
      tracks: 3,
      artists: 2,
      albums: 2,
      newTracks: 3,
      busiestDay: { date: "2026-03-02", plays: 3 },
      streaks: { longest: { days: 2, start: "2026-03-01", end: "2026-03-02" } },
    });
  });

  test("days and hours are those of the user's timezone", async () => {
    const days = await get(`/spotify/calendar?${PERIOD}`);
    expect(
      days.map((day: { date: string; plays: number }) => [day.date, day.plays]),
    ).toStrictEqual([
      ["2026-03-01", 1],
      ["2026-03-02", 3],
      ["2026-04-03", 1],
      ["2026-04-05", 1],
    ]);
    const hours = await get(`/spotify/time_per_hour_of_day?${PERIOD}`);
    expect(
      hours.toSorted((a: { _id: number }, b: { _id: number }) => a._id - b._id),
    ).toStrictEqual([
      { _id: 0, count: 1 },
      { _id: 11, count: 4 },
      { _id: 12, count: 1 },
    ]);
  });

  test("per month", async () => {
    expect(
      await get(`/spotify/songs_per?timeSplit=month&${PERIOD}`),
    ).toMatchObject([
      { _id: { year: 2026, month: 3 }, count: 4, differents: 3 },
      { _id: { year: 2026, month: 4 }, count: 2, differents: 2 },
    ]);
  });

  test("plays of a period of several days", async () => {
    expect(await get(`/spotify/listened_to?${PERIOD}`)).toStrictEqual({
      count: 6,
    });
    expect(
      await get(
        "/spotify/listened_to?start=2025-01-01T00:00:00Z&end=2025-02-01T00:00:00Z",
      ),
    ).toStrictEqual({ count: 0 });
  });

  test("ranks of a song and an artist", async () => {
    expect(await get(`/track/${songId(4)}/rank`)).toMatchObject({ index: 1 });
    expect(await get(`/artist/${artistId(1)}/rank`)).toMatchObject({
      index: 0,
      isMax: true,
    });
  });

  test("songs two people share", async () => {
    const shared = await get(
      `/spotify/collaborative/top/songs?mode=minima&otherIds[]=${other._id.toString()}&${PERIOD}`,
    );
    expect(shared[0].track.id).toBe(songId(4));
  });

  test("search", async () => {
    const { tracks } = await get("/search/song%204");
    expect(tracks.map((track: { id: string }) => track.id)).toStrictEqual([
      songId(4),
    ]);
  });
});

// Every one runs its queries on both MongoDB versions, and an empty account
// must not break them either
describe("every statistics route answers", () => {
  const params: Record<string, string> = {
    "/spotify/gethistory": "number=20&offset=0",
    "/spotify/removed-listens": "number=20&offset=0",
    "/spotify/top/songs": "nb=5",
    "/spotify/top/artists": "nb=5&sort=duration",
    "/spotify/top/albums": "nb=5",
    "/spotify/top/ranks": "type=track&nb=5",
    "/spotify/top/part-of-day": "type=artists",
    "/spotify/hooks/song": `id=${songId(1)}`,
    "/spotify/hooks/artist": `id=${artistId(1)}`,
    "/spotify/timeline": `type=artist&id=${artistId(1)}`,
    "/spotify/story/forgotten": "days=91",
  };
  // Read from the router, so a new route is tested without adding it here
  const routes = spotifyRouter.stack
    .flatMap(({ route }) =>
      route && "get" in (route as unknown as { methods: object }).methods
        ? [`/spotify${route.path}`]
        : [],
    )
    // Asks Spotify
    .filter((path) => path !== "/spotify/playlists");

  test.each(routes)("%s", async (path) => {
    const withOther = path.includes("collaborative")
      ? `&mode=average&otherIds[]=${other._id.toString()}`
      : "";
    const query = `${PERIOD}&${params[path] ?? ""}${withOther}`;
    const newcomer = await addUser(`newcomer to ${path}`);
    for (const as of [user, newcomer]) {
      const { status } = await callApi("GET", `${path}?${query}`, { as });
      expect(status).toBe(200);
    }
  });

  test.each([
    `/track/${songId(1)}`,
    `/track/${songId(1)}/stats`,
    `/artist/${artistId(1)}`,
    `/artist/${artistId(1)}/stats`,
    `/album/${albumId(1)}`,
    `/album/${albumId(1)}/stats`,
    `/album/${albumId(1)}/rank`,
    "/artist/search/artist",
    "/global/spotify-usage",
    "/isrc-merge",
    "/imports",
  ])("%s", async (path) => {
    await get(path);
  });

  test("a share link sees the same numbers", async () => {
    const path = `/spotify/calendar?${PERIOD}`;
    const { data } = await callApi("GET", `${path}&token=share`);
    expect(data).toStrictEqual(await get(path));
  });

  test("bad parameters are refused", async () => {
    for (const path of [
      "/spotify/overview",
      "/spotify/overview?start=never",
      `/spotify/top/songs?nb=501&${PERIOD}`,
    ]) {
      const { status } = await callApi("GET", path, { as: user });
      expect([path, status]).toStrictEqual([path, 400]);
    }
  });
});

describe("listens the user leaves out", () => {
  const plays = async () => (await get(`/spotify/overview?${PERIOD}`)).plays;

  test("a removed listen counts nowhere until it is restored", async () => {
    const history = await get("/spotify/gethistory?number=20&offset=0");
    const ids = [history[0]._id];

    await callApi("POST", "/spotify/listens/remove", {
      as: other,
      body: { ids },
    });
    expect(await plays()).toBe(6);

    await callApi("POST", "/spotify/listens/remove", {
      as: user,
      body: { ids },
    });
    expect(await plays()).toBe(5);
    expect(
      await get("/spotify/removed-listens?number=20&offset=0"),
    ).toHaveLength(1);

    await callApi("POST", "/spotify/listens/restore", {
      as: user,
      body: { ids },
    });
    expect(await plays()).toBe(6);
  });

  test("a blacklisted artist only counts on its own page", async () => {
    await callApi("POST", `/artist/blacklist/${artistId(2)}`, { as: user });
    expect(await plays()).toBe(4);
    const page = await get(`/artist/${artistId(2)}/stats`);
    expect(page.total.count).toBe(2);

    await callApi("POST", `/artist/unblacklist/${artistId(2)}`, { as: user });
    expect(await plays()).toBe(6);
  });
});
