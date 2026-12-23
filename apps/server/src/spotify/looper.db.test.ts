import { beforeEach, expect, test } from "vitest";

import { getUserFromField } from "../database";
import { InfosModel, UserModel } from "../database/Models";
import type { User } from "../database/schemas/user";
import { addUser } from "../testing/api";
import { emptyDatabase } from "../testing/db";
import { artistId, OTHER_VERSION, songId } from "../testing/fakeSpotify";
import { spotify } from "../testing/spotify";
import { SpotifyReauthRequiredError } from "../tools/errors/Spotify";
import { pollUser } from "./looper";

let user: User;

beforeEach(async () => {
  spotify.reset();
  await emptyDatabase();
  user = await addUser("user");
});

const played = (song: number, playedAt: string) => ({ song, playedAt });
const storedListens = async () => {
  const infos = await InfosModel.find().sort({ played_at: 1 }).lean();
  return infos.map((info) => info.id);
};

test("stores each play once", async () => {
  spotify.state.plays = [
    played(4, "2026-03-01T10:04:00Z"),
    played(1, "2026-03-01T10:00:00Z"),
  ];
  await pollUser(user);
  spotify.state.plays.unshift(played(1, "2026-03-01T10:08:00Z"));
  await pollUser(user);

  expect(await storedListens()).toStrictEqual([
    songId(1),
    songId(4),
    songId(1),
  ]);
  expect(await UserModel.findOne().lean()).toMatchObject({
    firstListenedAt: new Date("2026-03-01T10:00:00Z"),
  });
});

test("adds plays that Spotify reports late", async () => {
  spotify.state.plays = [played(1, "2026-03-01T10:00:00Z")];
  await pollUser(user);
  spotify.state.plays.push(played(4, "2026-03-01T08:00:00Z"));
  await pollUser(user);

  expect(await storedListens()).toStrictEqual([songId(4), songId(1)]);
});

test("another version of a stored recording counts for the same song", async () => {
  spotify.state.plays = [played(1, "2026-03-01T10:00:00Z")];
  await pollUser(user);
  spotify.state.plays = [played(1 + OTHER_VERSION, "2026-03-02T10:00:00Z")];
  await pollUser(user);
  // Known by the id it is stored under
  await pollUser(user);

  expect(await storedListens()).toStrictEqual([songId(1), songId(1)]);
});

test("a listen the user removed doesn't come back", async () => {
  spotify.state.plays = [played(1, "2026-03-01T10:00:00Z")];
  await pollUser(user);
  await InfosModel.updateMany({}, { blacklistedBy: ["listen"] });
  await pollUser(user);

  expect(await InfosModel.countDocuments()).toBe(1);
});

test("marks plays of blacklisted artists", async () => {
  await UserModel.updateOne(
    { _id: user._id },
    { "settings.blacklistedArtists": [artistId(1)] },
  );
  spotify.state.plays = [
    played(4, "2026-03-01T10:04:00Z"),
    played(1, "2026-03-01T10:00:00Z"),
  ];
  await pollUser((await getUserFromField("_id", user._id, false))!);

  expect(
    await InfosModel.distinct("id", { blacklistedBy: "artist" }),
  ).toStrictEqual([songId(1)]);
});

test("refreshes an old token, and marks a login that was revoked", async () => {
  await UserModel.updateOne({ _id: user._id }, { expiresIn: 0 });
  await pollUser(user);
  expect(await UserModel.findOne().lean()).toMatchObject({
    accessToken: "refreshed",
    refreshToken: "refresh",
  });

  spotify.state.isLoginRevoked = true;
  await UserModel.updateOne({ _id: user._id }, { expiresIn: 0 });
  await expect(pollUser(user)).rejects.toThrow(SpotifyReauthRequiredError);
  expect(await UserModel.findOne().lean()).toMatchObject({
    spotifyReauthRequired: true,
  });
});
