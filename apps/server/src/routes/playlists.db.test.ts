import { beforeEach, expect, test } from "vitest";

import type { User } from "../database/schemas/user";
import { addUser, callApi, useApi } from "../testing/api";
import { emptyDatabase } from "../testing/db";
import { song, songId } from "../testing/fakeSpotify";
import { addListens } from "../testing/listens";
import { spotify } from "../testing/spotify";
import { DAY_MS } from "../tools/date";

useApi();

let user: User;

const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS);
const uris = (songs: number[]) => songs.map((n) => song(n).uri);

beforeEach(async () => {
  spotify.reset();
  await emptyDatabase();
  user = await addUser("user");
});

test("saves the top songs as a playlist, or adds to one", async () => {
  await addListens(user._id, [
    { song: 1, at: daysAgo(3) },
    { song: 4, at: daysAgo(2) },
    { song: 4, at: daysAgo(1) },
  ]);
  // Only their own playlists are offered
  spotify.state.user.id = "user";
  const save = (body: object) =>
    callApi("POST", "/spotify/playlist/create", { as: user, body });
  await save({
    type: "top",
    name: "Top",
    nb: 10,
    interval: { start: daysAgo(10), end: new Date() },
  });
  expect(spotify.state.playlists).toMatchObject([
    { name: "Top", uris: uris([4, 1]) },
  ]);

  const [{ id }] = (await callApi("GET", "/spotify/playlists", { as: user }))
    .data;
  await save({ type: "specific", playlistId: id, songIds: [songId(7)] });
  expect(spotify.state.playlists[0]?.uris).toStrictEqual(uris([4, 1, 7]));
});
