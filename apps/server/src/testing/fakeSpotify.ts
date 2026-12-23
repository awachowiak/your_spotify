// Spotify as far as this app uses it: the login of accounts.spotify.com and
// the Web API, with songs made up from a number. The database tests use it in
// process, the browser tests (apps/e2e) as a server. That one runs this file
// with plain Node, so: type imports only, and no syntax that needs compiling.

interface FakeRequest {
  method: string;
  url: URL;
  body: string;
}

interface FakePlaylist {
  id: string;
  name: string;
  description: string;
  public: boolean;
  uris: string[];
}

export interface FakeState {
  user: { id: string; display_name: string };
  // Numbers of songs, newest first like Spotify's own lists
  plays: { song: number; playedAt: string }[];
  // Songs Spotify doesn't have
  missingSongs: number[];
  playlists: FakePlaylist[];
  // The request quota is used up, every request to the API fails
  isBlocked: boolean;
  // Refresh tokens stopped working, the user has to log in again
  isLoginRevoked: boolean;
}

// As long as Spotify's own ids
const idOf = (kind: string, n: number) => `${kind}${n}x`.padEnd(22, "0");
export const songId = (n: number) => idOf("song", n);
export const artistId = (n: number) => idOf("artist", n);
export const albumId = (n: number) => idOf("album", n);
const numberOf = (id: string) => Number(/^[a-z]+(\d+)x/.exec(id)?.[1]);

const picture = [{ url: "", width: 640, height: 640 }];

const artist = (n: number) => ({
  id: artistId(n),
  name: `Artist ${n}`,
  type: "artist",
  uri: `spotify:artist:${artistId(n)}`,
  href: "",
  external_urls: {},
});

const album = (n: number, artistNumber: number) => ({
  id: albumId(n),
  name: `Album ${n}`,
  album_type: "album",
  type: "album",
  uri: `spotify:album:${albumId(n)}`,
  href: "",
  external_urls: {},
  images: picture,
  artists: [artist(artistNumber)],
  release_date: `${1990 + (n % 30)}-05-01`,
  release_date_precision: "day",
});

// An artist has three songs, on one album: 1 to 3 are by artist 1. Song 1001 is
// song 1 again, the same recording (ISRC) on another album.
export const OTHER_VERSION = 1000;
export const song = (n: number) => {
  const original = n % OTHER_VERSION;
  const artistNumber = Math.ceil(original / 3);
  return {
    id: songId(n),
    name: `Song ${original}`,
    type: "track",
    uri: `spotify:track:${songId(n)}`,
    href: "",
    external_urls: {},
    external_ids: { isrc: `TEST${String(original).padStart(8, "0")}` },
    is_local: false,
    explicit: false,
    preview_url: "",
    disc_number: 1,
    track_number: ((original - 1) % 3) + 1,
    duration_ms: 180_000 + original * 1000,
    artists: [artist(artistNumber)],
    album: album(
      artistNumber + (n >= OTHER_VERSION ? OTHER_VERSION : 0),
      artistNumber,
    ),
  };
};

const emptyState = (): FakeState => ({
  user: { id: "listener", display_name: "Listener" },
  plays: [],
  missingSongs: [],
  playlists: [],
  isBlocked: false,
  isLoginRevoked: false,
});

const answer = (status: number, content?: unknown, headers = {}) => ({
  status,
  headers: { "Content-Type": "application/json", ...headers },
  body: content === undefined ? null : JSON.stringify(content),
});
const NOT_FOUND = { error: { status: 404, message: "Not found" } };

export class FakeSpotify {
  state = emptyState();
  // "GET /me/playlists", in the order they came
  requests: string[] = [];

  reset(changes: Partial<FakeState> = {}) {
    this.state = { ...emptyState(), ...changes };
    this.requests = [];
  }

  handle({ method, url, body }: FakeRequest) {
    if (url.host === "accounts.spotify.com" && url.pathname === "/api/token") {
      // Spotify reads the form from the body or the address
      return this.token(new URLSearchParams(body || url.search));
    }
    if (url.host !== "api.spotify.com") {
      throw new Error(`Tests must not contact ${url.host}`);
    }
    const path = url.pathname.replace(/^\/v1/, "");
    const name = `${method.toUpperCase()} ${path}`;
    this.requests.push(name);
    if (this.state.isBlocked) {
      return answer(
        429,
        { error: { status: 429, reason: "QUOTA_EXCEEDED" } },
        { "Retry-After": "3600" },
      );
    }
    return this.api(name, url, body ? JSON.parse(body) : {});
  }

  private token(form: URLSearchParams) {
    if (form.get("grant_type") === "refresh_token") {
      return this.state.isLoginRevoked
        ? answer(400, { error: "invalid_grant" })
        : answer(200, { access_token: "refreshed", expires_in: 3600 });
    }
    if (form.get("code") !== "good-code") {
      return answer(400, { error: "invalid_grant" });
    }
    return answer(200, {
      access_token: "access",
      refresh_token: "refresh",
      expires_in: 3600,
    });
  }

  private api(name: string, url: URL, data: any) {
    const { state } = this;
    const id = name.split("/")[2] ?? "";
    const playlist = state.playlists.find((one) => one.id === id);

    if (/^GET \/(tracks|artists|albums)\//.test(name) && !numberOf(id)) {
      return answer(400, { error: { status: 400, message: "Invalid id" } });
    }
    switch (name.replace(id || "\0", ":id")) {
      case "GET /tracks/:id":
        return state.missingSongs.includes(numberOf(id))
          ? answer(404, NOT_FOUND)
          : answer(200, song(numberOf(id)));
      case "GET /artists/:id":
        return answer(200, {
          ...artist(numberOf(id)),
          genres: [],
          images: picture,
        });
      case "GET /albums/:id": {
        const n = numberOf(id);
        return answer(200, album(n, n % OTHER_VERSION));
      }
      case "POST /playlists/:id/items":
      case "POST /playlists/:id/tracks":
        if (!playlist) {
          return answer(404, NOT_FOUND);
        }
        playlist.uris.push(...data.uris);
        return answer(200, { snapshot_id: `snapshot${playlist.uris.length}` });
    }

    switch (name) {
      case "GET /me":
        return answer(200, state.user);
      case "GET /me/player/recently-played":
        return answer(200, {
          items: state.plays
            .slice(0, 50)
            .map((play) => ({
              played_at: play.playedAt,
              track: song(play.song),
            })),
        });
      case "GET /me/playlists":
        return answer(200, {
          next: null,
          items: state.playlists.map((one) => ({ ...one, owner: state.user })),
        });
      case "POST /me/playlists": {
        const created = {
          id: idOf("playlist", state.playlists.length + 1),
          name: data.name,
          description: data.description,
          public: data.public,
          uris: [],
        };
        state.playlists.push(created);
        return answer(201, { id: created.id });
      }
      case "GET /search": {
        // "track:Song 5 artist:Artist 2"
        const n = Number(
          /track:Song (\d+)/.exec(url.searchParams.get("q") ?? "")?.[1],
        );
        const isKnown = n > 0 && !state.missingSongs.includes(n);
        return answer(200, { tracks: { items: isKnown ? [song(n)] : [] } });
      }
    }
    throw new Error(`The fake Spotify has no answer to ${name}`);
  }
}
