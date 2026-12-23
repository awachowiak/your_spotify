// Loaded into the app's server (NODE_OPTIONS): whatever it asks on the
// internet, the fake Spotify gets
const realFetch = globalThis.fetch;

globalThis.fetch = (input, init) =>
  realFetch("http://spotify:9180/", {
    ...init,
    headers: { ...init?.headers, "x-url": String(input) },
  });
