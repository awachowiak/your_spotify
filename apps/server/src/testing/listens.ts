// Stores songs of the fake Spotify with listens, the way the poller does
import type { Types } from "mongoose";

import { addTrackIdsToUser } from "../database";
import type { SpotifyTrack } from "../database/schemas/track";
import {
  getTracksAlbumsArtists,
  storeTrackAlbumArtist,
} from "../spotify/dbTools";
import { song } from "./fakeSpotify";

export async function addSongs(userId: Types.ObjectId, songs: number[]) {
  const result = await getTracksAlbumsArtists(
    userId.toString(),
    songs.map((n) => song(n) as unknown as SpotifyTrack),
  );
  await storeTrackAlbumArtist(result);
  return result.tracksBySpotifyId;
}

export async function addListens(
  userId: Types.ObjectId,
  listens: { song: number; at: string | Date }[],
) {
  const tracks = await addSongs(userId, [
    ...new Set(listens.map((listen) => listen.song)),
  ]);
  await addTrackIdsToUser(
    userId.toString(),
    listens.map(({ song: n, at }) => {
      const { id, album, artists, duration_ms } = song(n);
      return {
        id: tracks.get(id)!.id,
        albumId: album.id,
        primaryArtistId: artists[0]!.id,
        artistIds: artists.map((artist) => artist.id),
        durationMs: duration_ms,
        played_at: new Date(at),
      };
    }),
  );
}
