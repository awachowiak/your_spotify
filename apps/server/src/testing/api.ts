// Calls the real app over HTTP, as a logged in user, a share-link guest or
// nobody
import type { AddressInfo } from "net";

import { sign } from "jsonwebtoken";
import { afterAll, beforeAll } from "vitest";

import { app } from "../app";
import { createUser, storeInUser } from "../database";
import {
  createPrivateData,
  getPrivateData,
} from "../database/queries/privateData";
import type { User } from "../database/schemas/user";
import { emptyDatabase } from "./db";

let endpoint = "";
let jwtPrivateKey = "";

// Call it once in a test file that uses callApi
export function useApi() {
  let server: ReturnType<typeof app.listen>;
  beforeAll(async () => {
    await createPrivateData();
    await emptyDatabase();
    ({ jwtPrivateKey } = (await getPrivateData())!);
    await new Promise<void>((resolve) => {
      server = app.listen(0, "127.0.0.1", () => resolve());
    });
    endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => {
    server.close();
  });
}

// Logged in to Spotify too, with a token that doesn't have to be refreshed
export async function addUser(name: string, changes: Partial<User> = {}) {
  const { _id } = await createUser(name, name, changes.admin ?? false);
  return (await storeInUser("_id", _id, {
    accessToken: "access",
    refreshToken: "refresh",
    expiresIn: Date.now() + 3_600_000,
    ...changes,
  }))!;
}

const sessionOf = (user: User) =>
  sign({ userId: user._id.toString() }, jwtPrivateKey, { expiresIn: "1h" });

interface Call {
  as?: User;
  session?: string;
  cookie?: string;
  body?: unknown;
  origin?: string;
}

export async function callApi(
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  { as, session, cookie, body, origin }: Call = {},
) {
  const token = session ?? (as && sessionOf(as));
  const isForm = body instanceof FormData;
  const response = await fetch(endpoint + path, {
    method,
    redirect: "manual",
    headers: {
      ...((token || cookie) && { cookie: cookie ?? `token=${token}` }),
      ...(body !== undefined &&
        !isForm && { "content-type": "application/json" }),
      ...(origin && { origin }),
    },
    body: isForm || body === undefined ? body : JSON.stringify(body),
  });
  const text = await response.text();
  let data: any = text;
  try {
    data = JSON.parse(text);
  } catch {
    // Not every answer is JSON
  }
  return {
    status: response.status,
    data,
    location: response.headers.get("location"),
    cookies: response.headers.getSetCookie(),
  };
}
