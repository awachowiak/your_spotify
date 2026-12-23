import { expect, test } from "vitest";

import { isForeignWrite, needsRenewal } from "./middleware";

// A 30-day session issued at 0, in seconds
const DAY = 24 * 60 * 60;
const session = { iat: 1_000_000, exp: 1_000_000 + 30 * DAY };
const at = (days: number) => (session.iat + days * DAY) * 1000;

test("a session is renewed only once half its lifetime has passed", () => {
  expect(needsRenewal(session, at(1))).toBe(false);
  expect(needsRenewal(session, at(15))).toBe(false);
  expect(needsRenewal(session, at(15.01))).toBe(true);
  expect(needsRenewal(session, at(29))).toBe(true);
});

test("a token without issue or expiry time is never renewed", () => {
  expect(needsRenewal({ exp: session.exp }, at(29))).toBe(false);
  expect(needsRenewal({ iat: session.iat }, at(29))).toBe(false);
  expect(needsRenewal({}, at(29))).toBe(false);
});

const CLIENT = "https://stats.example.com";
const WRITES = ["POST", "PUT", "PATCH", "DELETE"];

test("a write from an origin that isn't allowed is foreign", () => {
  const foreign = (origin: string) =>
    WRITES.filter((method) => isForeignWrite(method, origin, [CLIENT]));

  // Another app on the same domain still gets the SameSite=Strict cookie sent
  expect(foreign("https://other.example.com")).toStrictEqual(WRITES);
  expect(foreign("https://stats.example.com:8443")).toStrictEqual(WRITES);
  expect(foreign("http://stats.example.com")).toStrictEqual(WRITES);
  // Sandboxed frames and local files
  expect(foreign("null")).toStrictEqual(WRITES);
  expect(foreign("")).toStrictEqual(WRITES);
});

test("writes from every allowed origin pass", () => {
  const allowed = [CLIENT, "https://second.example.com"];
  expect(
    WRITES.filter((method) =>
      allowed.some((origin) => isForeignWrite(method, origin, allowed)),
    ),
  ).toStrictEqual([]);
});

test("a write without an origin passes, only browsers send one", () => {
  expect(isForeignWrite("POST", undefined, [CLIENT])).toBe(false);
});

test("reads pass from any origin", () => {
  expect(
    ["GET", "HEAD", "OPTIONS"].filter((method) =>
      isForeignWrite(method, "https://other.example.com", [CLIENT]),
    ),
  ).toStrictEqual([]);
});

test("writes pass from any origin when all origins are allowed", () => {
  expect(isForeignWrite("POST", "https://other.example.com", undefined)).toBe(
    false,
  );
  expect(isForeignWrite("POST", "null", undefined)).toBe(false);
});
