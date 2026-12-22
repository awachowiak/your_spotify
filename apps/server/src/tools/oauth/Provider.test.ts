import {
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
  vi,
  type Mock,
} from "vitest";

import { Spotify, tokensFrom } from "./Provider";

// Every request is counted in the database
vi.mock("../../database/queries/spotifyUsage", () => ({
  recordSpotifyRequest: () => {},
}));

const NOW = new Date("2026-11-01T12:00:00Z").getTime();

test("a new refresh token from Spotify is kept", () => {
  expect(
    tokensFrom(
      { access_token: "a", refresh_token: "r", expires_in: 3600 },
      NOW,
    ),
  ).toStrictEqual({
    accessToken: "a",
    refreshToken: "r",
    expiresIn: NOW + 3600 * 1000,
  });
});

test("without a new refresh token the stored one is left alone", () => {
  expect(
    tokensFrom({ access_token: "a", expires_in: 3600 }, NOW),
  ).toStrictEqual({ accessToken: "a", expiresIn: NOW + 3600 * 1000 });
});

describe("token requests", () => {
  const TOKEN_URL = "https://accounts.spotify.com/api/token";
  const REDIRECT = "https://api.example.com/oauth/spotify/callback";
  let fetchMock: Mock<typeof fetch>;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    fetchMock = vi.fn<typeof fetch>(
      async () => new Response('{"access_token":"a","expires_in":3600}'),
    );
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(async () => {
    // The queue is shared, its delay after a request would hold up the next test
    await vi.runAllTimersAsync();
    vi.useRealTimers();
  });

  const provider = new Spotify("id", "secret", "scope", REDIRECT);
  const sentForm = () => {
    const [url, init] = fetchMock.mock.calls[0]!;
    return {
      url: String(url),
      form: Object.fromEntries(new URLSearchParams(String(init?.body))),
      headers: init?.headers,
    };
  };

  test("a login sends the code and client secret in the body only", async () => {
    await provider.exchangeCode("the-code", "the-state");
    expect(sentForm()).toStrictEqual({
      url: TOKEN_URL,
      form: {
        grant_type: "authorization_code",
        code: "the-code",
        redirect_uri: REDIRECT,
        client_id: "id",
        client_secret: "secret",
        state: "the-state",
      },
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
    });
  });

  test("a refresh sends the refresh token in the body only", async () => {
    await provider.refresh("the-refresh-token");
    expect(sentForm()).toStrictEqual({
      url: TOKEN_URL,
      form: { grant_type: "refresh_token", refresh_token: "the-refresh-token" },
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${Buffer.from("id:secret").toString("base64")}`,
      },
    });
  });
});
