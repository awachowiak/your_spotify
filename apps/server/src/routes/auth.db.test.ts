import { beforeEach, expect, test } from "vitest";

import { UserModel } from "../database/Models";
import type { User } from "../database/schemas/user";
import { addUser, callApi, useApi } from "../testing/api";
import { emptyDatabase } from "../testing/db";
import { spotify } from "../testing/spotify";

useApi();

let admin: User;
let user: User;

beforeEach(async () => {
  spotify.reset();
  await emptyDatabase();
  admin = await addUser("admin", { admin: true });
  user = await addUser("user", { publicToken: "share" });
});

// Goes through the login like a browser, returns where it ends up
async function logIn(
  code = "good-code",
  changeState = (state: string) => state,
) {
  const start = await callApi("GET", "/oauth/spotify");
  const state = new URL(start.location!).searchParams.get("state")!;
  return callApi(
    "GET",
    `/oauth/spotify/callback?code=${code}&state=${changeState(state)}`,
    { cookie: start.cookies[0]!.split(";")[0]! },
  );
}

const tokenOf = (cookies: string[]) =>
  cookies.map((cookie) => /^token=([^;]+)/.exec(cookie)?.[1]).find(Boolean);

const isLoggedIn = async (session: string | undefined) =>
  (await callApi("GET", "/me", { session })).data.status;

test("a first login creates an account, the next one uses it", async () => {
  const first = await logIn();
  await logIn();

  expect(first.location).toBe("http://localhost:3000");
  expect(await isLoggedIn(tokenOf(first.cookies))).toBe(true);
  const accounts = await UserModel.find({ spotifyId: "listener" }).lean();
  expect(accounts).toMatchObject([
    { username: "Listener", admin: false, accessToken: "access" },
  ]);
});

test("the first account of a server is its admin", async () => {
  await UserModel.deleteMany({});
  await logIn();

  expect(await UserModel.findOne().lean()).toMatchObject({ admin: true });
});

test("a login with a wrong code or state is refused", async () => {
  for (const login of [
    await logIn("bad-code"),
    await logIn("good-code", (state) => `${state}x`),
  ]) {
    expect(login.location).toBe(
      "http://localhost:3000/login?error=login_failed",
    );
    expect(tokenOf(login.cookies)).toBeUndefined();
  }
  expect(await UserModel.countDocuments({ spotifyId: "listener" })).toBe(0);
});

test("nobody new can log in when registrations are closed", async () => {
  await callApi("POST", "/global/preferences", {
    as: admin,
    body: { allowRegistrations: false },
  });
  const login = await logIn();

  expect(login.location).toBe("http://localhost:3000/registrations-disabled");
  expect(await UserModel.countDocuments({ spotifyId: "listener" })).toBe(0);
});

test("tokens never leave the server", async () => {
  const { data } = await callApi("GET", "/me", { as: user });

  expect(data.user).toMatchObject({ username: "user" });
  expect(data.user).not.toHaveProperty("accessToken");
  expect(data.user).not.toHaveProperty("refreshToken");
});

test("a share link shows the stats and nothing else", async () => {
  const accounts = await callApi("GET", "/accounts?token=share");
  expect(accounts.data).toHaveLength(1);

  const writes = [
    ["POST", "/settings"],
    ["PUT", "/rename"],
    ["POST", "/generate-public-token"],
    ["GET", "/spotify/removed-listens"],
  ] as const;
  for (const [method, path] of writes) {
    const { status } = await callApi(method, `${path}?token=share`);
    expect([path, status]).toStrictEqual([path, 401]);
  }

  await callApi("POST", "/delete-public-token", { as: user });
  expect((await callApi("GET", "/accounts?token=share")).status).toBe(401);
});

test("only admins manage accounts", async () => {
  const id = user._id.toString();
  const body = { status: true };

  for (const [method, path] of [
    ["PUT", `/admin/${id}`],
    ["DELETE", `/account/${id}`],
    ["POST", "/global/preferences"],
    ["GET", "/global/spotify-usage"],
  ] as const) {
    const { status } = await callApi(method, path, {
      as: user,
      body: method === "GET" ? undefined : body,
    });
    expect([path, status]).toStrictEqual([path, 403]);
  }

  await callApi("PUT", `/admin/${id}`, { as: admin, body });
  expect(await UserModel.findById(id).lean()).toMatchObject({ admin: true });
  await callApi("PUT", `/admin/${id}`, { as: admin, body: { status: false } });
  const last = await callApi("PUT", `/admin/${admin._id.toString()}`, {
    as: admin,
    body: { status: false },
  });
  expect(last.data).toStrictEqual({ code: "CANNOT_HAVE_ZERO_ADMIN" });
});
