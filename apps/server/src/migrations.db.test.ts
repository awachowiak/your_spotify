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
    GlobalPreferencesModel.deleteMany({}),
    PrivateDataModel.deleteMany({}),
    MigrationModel.deleteMany({}),
  ]);
});

afterEach(() => {
  vi.restoreAllMocks();
});

// They end the process, the server starts in a new one
async function migrate() {
  const exit = vi.spyOn(process, "exit").mockReturnValue(undefined as never);
  runMigrations();
  await vi.waitFor(() => expect(exit).toHaveBeenCalled(), 10_000);
  expect(exit).toHaveBeenCalledWith(0);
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

test("a database from before all migrations works afterwards", async () => {
  // Past the models, they would add today's fields
  const users = await UserModel.collection.insertMany([
    {
      username: "old",
      password: "hash",
      activated: true,
      // Really old ones have none, and the login migration fails on them: the
      // Spotify client refuses users without it
      spotifyId: "listener",
      accessToken: "access",
      refreshToken: "refresh",
      expiresIn: Date.now() + 3_600_000,
      tracks: ["listen"],
      settings: { blacklistedArtists: [artistId(2)] },
    },
    { username: "never connected", spotifyId: "none" },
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
