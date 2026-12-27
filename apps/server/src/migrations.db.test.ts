import { afterEach, beforeEach, expect, test, vi } from "vitest";

import {
  AlbumModel,
  GlobalPreferencesModel,
  InfosModel,
  IsrcLookupModel,
  MigrationModel,
  PrivateDataModel,
  TrackModel,
  UserModel,
} from "./database/Models";
import { runMigrations } from "./migrations";
import { albumId, artistId, song, songId } from "./testing/fakeSpotify";
import { spotify } from "./testing/spotify";

beforeEach(async () => {
  spotify.reset();
  await Promise.all([
    UserModel.deleteMany({}),
    InfosModel.deleteMany({}),
    GlobalPreferencesModel.deleteMany({}),
    PrivateDataModel.deleteMany({}),
    MigrationModel.deleteMany({}),
  ]);
});

afterEach(() => {
  vi.restoreAllMocks();
});

// They end the process, the server starts in a new one
async function migrate(exitCode = 0) {
  const exit = vi.spyOn(process, "exit").mockReturnValue(undefined as never);
  runMigrations();
  await vi.waitFor(() => expect(exit).toHaveBeenCalled(), 10_000);
  expect(exit).toHaveBeenCalledWith(exitCode);
  exit.mockRestore();
}

test("a new server gets its settings and its key once", async () => {
  await migrate();
  const [key] = await PrivateDataModel.find().lean();
  await migrate();

  expect(key?.jwtPrivateKey).toHaveLength(43);
  expect(await PrivateDataModel.find().lean()).toStrictEqual([key]);
  expect(await GlobalPreferencesModel.countDocuments()).toBe(1);
});

// Accounts had no Spotify id yet, so the server can't create this index on
// their database before the login migration
const dropSpotifyIdIndex = () =>
  UserModel.collection.dropIndex("spotifyId_1").catch(() => {});

test("a database from before all migrations works afterwards", async () => {
  await dropSpotifyIdIndex();
  // Past the models, they would add today's fields
  const users = await UserModel.collection.insertMany([
    {
      username: "old",
      password: "hash",
      activated: true,
      accessToken: "access",
      refreshToken: "refresh",
      expiresIn: Date.now() + 3_600_000,
      tracks: ["listen"],
      settings: { blacklistedArtists: [artistId(2)] },
    },
    { username: "never connected" },
  ]);
  await InfosModel.collection.insertMany(
    [1, 4].map((n) => ({
      owner: users.insertedIds[0],
      id: songId(n),
      played_at: new Date(Date.UTC(2020, 0, n)),
    })),
  );
  const { external_ids: _, ...old } = song(4);
  await TrackModel.collection.insertMany([
    // Song 1 is missing, it is looked up
    {
      ...old,
      isrc: "test-0000-0004",
      album: albumId(2),
      artists: [artistId(2)],
    },
    {
      ...old,
      id: "copy",
      album: albumId(2),
      artists: [artistId(2)],
      mergedInto: songId(4),
      isrc: "LEFTOVER",
    },
  ]);
  await migrate();

  expect(await UserModel.collection.find().toArray()).toMatchObject([
    {
      username: "old",
      spotifyId: "listener",
      admin: true,
      firstListenedAt: new Date("2020-01-01"),
      settings: { nbElements: 10, metricUsed: "number", dateFormat: "default" },
    },
  ]);
  const [user] = await UserModel.collection.find().toArray();
  expect(user).not.toHaveProperty("password");
  expect(user).not.toHaveProperty("tracks");

  const listens = await InfosModel.find().sort({ played_at: 1 }).lean();
  expect(listens).toMatchObject([
    { albumId: albumId(1), primaryArtistId: artistId(1), durationMs: 181_000 },
    {
      albumId: albumId(2),
      primaryArtistId: artistId(2),
      durationMs: 184_000,
      blacklistedBy: ["artist"],
    },
  ]);
  expect(listens[0]).not.toHaveProperty("blacklistedBy");
  expect(await AlbumModel.countDocuments()).toBe(2);

  expect(await TrackModel.findOne({ id: songId(4) }).lean()).toMatchObject({
    isrc: "TEST00000004",
  });
  expect(await TrackModel.countDocuments({ isrc: "LEFTOVER" })).toBe(0);
  expect(await IsrcLookupModel.countDocuments()).toBe(0);
});

test("of two accounts with one Spotify login, the older history stays", async () => {
  await dropSpotifyIdIndex();
  const { insertedIds } = await UserModel.collection.insertMany(
    ["newer", "older"].map((username) => ({
      username,
      accessToken: "access",
      refreshToken: "refresh",
      expiresIn: 0,
      settings: {},
    })),
  );
  await InfosModel.collection.insertMany(
    [2021, 2020].map((year, n) => ({
      owner: insertedIds[n],
      id: songId(1),
      played_at: new Date(Date.UTC(year, 0, 1)),
    })),
  );
  await migrate();

  expect(await UserModel.collection.find().toArray()).toMatchObject([
    { username: "older", spotifyId: "listener" },
  ]);
  expect(await InfosModel.distinct("owner")).toStrictEqual([insertedIds[1]]);
});

test("an account Spotify doesn't let in anymore keeps its history", async () => {
  await dropSpotifyIdIndex();
  spotify.reset({ isLoginRevoked: true });
  const { insertedId } = await UserModel.collection.insertOne({
    username: "expired",
    accessToken: "access",
    refreshToken: "refresh",
    expiresIn: 0,
    settings: {},
  });
  await InfosModel.collection.insertOne({
    owner: insertedId,
    id: songId(1),
    played_at: new Date("2020-01-01"),
  });

  // Docker starts the server again after each failure
  await migrate(1);
  await migrate(1);
  expect(await UserModel.collection.findOne()).toMatchObject({
    username: "expired",
    accessToken: "access",
    refreshToken: "refresh",
  });
  expect(await InfosModel.countDocuments({ owner: insertedId })).toBe(1);

  // The way out: with the id, the next login finds the account
  await UserModel.collection.updateOne(
    { _id: insertedId },
    { $set: { spotifyId: "listener" } },
  );
  await migrate();
  expect(await UserModel.collection.findOne()).toMatchObject({
    username: "expired",
    spotifyId: "listener",
  });
  expect(await InfosModel.countDocuments({ owner: insertedId })).toBe(1);
});
