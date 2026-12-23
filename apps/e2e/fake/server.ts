// The fake Spotify as a server. The tests read and change what it knows at
// /state, all other requests come from the app (redirect.mjs).
import { createServer } from "node:http";

import { FakeSpotify } from "../../server/src/testing/fakeSpotify.ts";

const spotify = new FakeSpotify();

createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(chunk as Buffer);
  }
  const body = Buffer.concat(chunks).toString();

  if (req.url === "/state") {
    if (req.method === "POST") {
      Object.assign(spotify.state, JSON.parse(body));
    }
    res.end(
      JSON.stringify({ state: spotify.state, requests: spotify.requests }),
    );
    return;
  }
  try {
    const url = new URL(String(req.headers["x-url"]));
    // The app asks for its newest version
    if (url.host === "api.github.com") {
      res.end("[]");
      return;
    }
    const answer = spotify.handle({ method: req.method ?? "GET", url, body });
    res.writeHead(answer.status, answer.headers).end(answer.body);
  } catch (error) {
    // MusicBrainz too, the app has to live without it
    console.log(String(error));
    res.writeHead(503).end();
  }
}).listen(9180);
