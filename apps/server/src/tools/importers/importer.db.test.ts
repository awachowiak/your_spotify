import { beforeEach, expect, test, vi } from "vitest";

import { InfosModel } from "../../database/Models";
import {
  getAlbumsWithoutArtist,
  getInfosWithoutTracks,
  getTracksWithoutAlbum,
} from "../../database/queries/tools";
import type { User } from "../../database/schemas/user";
import { addUser, callApi, useApi } from "../../testing/api";
import { emptyDatabase } from "../../testing/db";
import { artistId, song, songId } from "../../testing/fakeSpotify";
import { addListens } from "../../testing/listens";
import { spotify } from "../../testing/spotify";

useApi();

let user: User;

beforeEach(async () => {
  spotify.reset();
  await emptyDatabase();
  user = await addUser("user");
});

// Uploads a file like the page does, and waits until the import has ended
async function importFile(type: "privacy" | "full-privacy", content: unknown) {
  const body = new FormData();
  body.append(
    "imports",
    new Blob([JSON.stringify(content)], { type: "application/json" }),
    "history.json",
  );
  const { status, data } = await callApi("POST", `/import/${type}`, {
    as: user,
    body,
  });
  if (status !== 200) {
    return { status, code: data.code };
  }
  const ended = await vi.waitFor(async () => {
    const answer = await callApi("GET", "/imports", { as: user });
    expect(answer.data[0].status).not.toBe("progress");
    return answer.data[0];
  }, 10_000);
  return { status, result: ended.status };
}

const extendedPlay = (n: number, ts: string, ms_played = 100_000) => ({
  ts,
  ms_played,
  spotify_track_uri: `spotify:track:${songId(n)}`,
  master_metadata_track_name: song(n).name,
  master_metadata_album_artist_name: song(n).artists[0]!.name,
  master_metadata_album_album_name: song(n).album.name,
  reason_end: "trackdone",
  offline: false,
});

const accountPlay = (n: number, endTime: string, msPlayed = 100_000) => ({
  endTime,
  artistName: song(n).artists[0]!.name,
  trackName: song(n).name,
  msPlayed,
});

const storedListens = async () => {
  const infos = await InfosModel.find().sort({ played_at: 1 }).lean();
  return infos.map((info) => info.id);
};

// A listen without its song, or a song without its album, breaks pages
const brokenLinks = async () =>
  (
    await Promise.all([
      getInfosWithoutTracks(),
      getTracksWithoutAlbum(),
      getAlbumsWithoutArtist(),
    ])
  ).flat();

test("the extended history is stored with its songs", async () => {
  const history = [
    extendedPlay(1, "2020-01-01T10:00:00Z"),
    extendedPlay(2, "2020-01-01T11:00:00Z"),
    // Skipped: under 30 seconds
    extendedPlay(4, "2020-01-01T12:00:00Z", 5_000),
    extendedPlay(1, "2020-01-02T10:00:00Z"),
  ];
  expect(await importFile("full-privacy", history)).toStrictEqual({
    status: 200,
    result: "success",
  });
  expect(await storedListens()).toStrictEqual([
    songId(1),
    songId(2),
    songId(1),
  ]);
  expect(await brokenLinks()).toStrictEqual([]);
  expect(await InfosModel.distinct("primaryArtistId")).toStrictEqual([
    artistId(1),
  ]);
});

test("importing the same history again adds nothing", async () => {
  const history = [
    extendedPlay(1, "2020-01-01T10:00:00Z"),
    extendedPlay(2, "2020-01-01T11:00:00Z"),
  ];
  await importFile("full-privacy", history);
  await importFile("full-privacy", history);

  expect(await storedListens()).toStrictEqual([songId(1), songId(2)]);
});

test("a play the poller stored before is not stored twice", async () => {
  await addListens(user._id, [{ song: 1, at: "2020-01-01T10:00:05Z" }]);
  await importFile("full-privacy", [
    extendedPlay(1, "2020-01-01T10:00:00Z"),
    extendedPlay(1, "2020-01-01T11:00:00Z"),
  ]);

  expect(await storedListens()).toStrictEqual([songId(1), songId(1)]);
});

test("the account data finds its songs by name", async () => {
  await addListens(user._id, [{ song: 1, at: "2026-01-01T10:00:00Z" }]);
  spotify.state.missingSongs = [7];
  const { result } = await importFile("privacy", [
    accountPlay(1, "2020-01-01 10:00"),
    accountPlay(4, "2020-01-01 11:00"),
    // Twice in the export
    accountPlay(4, "2020-01-01 11:00"),
    accountPlay(4, "2020-01-01 12:00"),
    accountPlay(7, "2020-01-01 13:00"),
    accountPlay(2, "2020-01-01 14:00", 5_000),
  ]);

  expect(result).toBe("success");
  expect(await storedListens()).toStrictEqual([
    songId(1),
    songId(4),
    songId(4),
    songId(1),
  ]);
});

test("a wrong file is refused and stores nothing", async () => {
  expect(await importFile("full-privacy", [{ some: "thing" }])).toStrictEqual({
    status: 400,
    code: "IMPORT_INIT_FAILED",
  });
  expect(await storedListens()).toStrictEqual([]);
});

// Last: the block stays in force for the rest of the file
test("an import waits while Spotify blocks requests, and can be removed", async () => {
  spotify.state.isBlocked = true;
  const { result } = await importFile("privacy", [
    accountPlay(1, "2020-01-01 10:00"),
  ]);
  expect(result).toBe("waiting");

  const { data } = await callApi("GET", "/imports", { as: user });
  const path = `/import/clean/${data[0]._id}`;
  const stranger = await addUser("stranger");
  expect((await callApi("DELETE", path, { as: stranger })).status).toBe(404);
  expect((await callApi("DELETE", path, { as: user })).status).toBe(204);
});
