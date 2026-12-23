import { expect, test } from "vitest";

import { isRefresh, keepIfEqual } from "./refresh";

const at = (iso: string) => new Date(iso);
const today = [at("2026-08-04T00:00Z"), at("2026-08-04T10:00Z"), 20];

test("the same request a minute later is a refresh", () => {
  expect(
    isRefresh(today, [at("2026-08-04T00:00Z"), at("2026-08-04T10:01Z"), 20]),
  ).toBe(true);
});

test("another period or another argument is not", () => {
  expect(
    isRefresh(today, [at("2026-08-03T00:00Z"), at("2026-08-04T10:01Z"), 20]),
  ).toBe(false);
  expect(isRefresh(today, [today[0], at("2026-08-05T10:00Z"), 20])).toBe(false);
  expect(isRefresh(today, [today[0], today[1], 5])).toBe(false);
  expect(isRefresh(today, today.slice(0, 2))).toBe(false);
});

test("an equal answer keeps the old object", () => {
  const old = { count: 1 };
  expect(keepIfEqual(old, { count: 1 })).toBe(old);
  expect(keepIfEqual(old, { count: 2 })).toStrictEqual({ count: 2 });
});
