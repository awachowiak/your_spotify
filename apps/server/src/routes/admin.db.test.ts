import { beforeEach, expect, test, vi } from "vitest";

import { InfosModel, TrackModel, UserModel } from "../database/Models";
import type { User } from "../database/schemas/user";
import { addUser, callApi, useApi } from "../testing/api";
import { emptyDatabase } from "../testing/db";
import { OTHER_VERSION, song, songId } from "../testing/fakeSpotify";
import { addListens } from "../testing/listens";
import { spotify } from "../testing/spotify";

useApi();

let admin: User;
let user: User;

beforeEach(async () => {
  spotify.reset();
  await emptyDatabase();
  admin = await addUser("admin", { admin: true });
  user = await addUser("user");
});

test("deleting an account deletes its data and nobody else's", async () => {
  const at = "2026-03-01T10:00:00Z";
  await addListens(admin._id, [{ song: 1, at }]);
  await addListens(user._id, [
    { song: 1, at },
    { song: 4, at },
  ]);
  const { status } = await callApi(
    "DELETE",
    `/account/${user._id.toString()}`,
    { as: admin },
  );

  expect(status).toBe(204);
  expect(await UserModel.distinct("username")).toStrictEqual(["admin"]);
  expect(await InfosModel.distinct("owner")).toStrictEqual([admin._id]);
  // Only songs nobody has left go
  expect(await TrackModel.distinct("id")).toStrictEqual([songId(1)]);
});

test("merging versions of a recording moves their listens", async () => {
  await addListens(user._id, [
    { song: 1, at: "2026-03-01T10:00:00Z" },
    { song: 1, at: "2026-03-02T10:00:00Z" },
  ]);
  // As stored before ISRCs were: a track of its own
  const { id, name, artists, album } = song(1 + OTHER_VERSION);
  await TrackModel.create({
    id,
    name,
    artists: [artists[0]!.id],
    album: album.id,
  });
  await InfosModel.create({
    owner: user._id,
    id,
    albumId: album.id,
    primaryArtistId: artists[0]!.id,
    artistIds: [artists[0]!.id],
    durationMs: 1,
    played_at: new Date("2026-03-03T10:00:00Z"),
  });
  const { storeIsrcLookup } = await import("../database/queries/isrcMerge");
  await storeIsrcLookup(id, "TEST00000001");

  const { data } = await callApi("GET", "/isrc-merge", { as: admin });
  expect(data.plan).toMatchObject({ tracksToMerge: 1, listensToRepoint: 1 });

  const { status } = await callApi("POST", "/isrc-merge/apply", { as: admin });
  expect(status).toBe(202);
  await vi.waitFor(async () => {
    const after = await callApi("GET", "/isrc-merge", { as: admin });
    expect(after.data.job).toMatchObject({
      lastApply: { tracksMerged: 1, listensRepointed: 1 },
    });
  }, 10_000);

  expect(await InfosModel.distinct("id")).toStrictEqual([songId(1)]);
  expect(await TrackModel.findOne({ id }).lean()).toMatchObject({
    mergedInto: songId(1),
  });
  expect((await callApi("GET", "/isrc-merge", { as: user })).status).toBe(403);
});
