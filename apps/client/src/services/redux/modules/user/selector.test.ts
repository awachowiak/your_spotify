import { expect, test, vi } from "vitest";

import { RootState } from "../..";
import { resetPresetDates } from "../../../intervals";
import { selectRawAllInterval, selectRawIntervalDetail } from "./selector";

// Needs a browser, and nothing here uses it
vi.mock("../../../tools", () => ({}));

test("periods that end now move on, although nothing in the store changed", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 21, 15, 30));
  resetPresetDates();
  const state = {
    user: { user: null, intervalDetail: { type: "preset", index: 0 } },
  } as unknown as RootState;

  const before = selectRawIntervalDetail(state);
  // The same object within the minute: pages load again when it changes
  vi.setSystemTime(new Date(2026, 10, 21, 15, 30, 30));
  expect(selectRawIntervalDetail(state)).toBe(before);

  vi.setSystemTime(new Date(2026, 10, 21, 15, 40));
  const later = new Date(2026, 10, 21, 15, 40);
  expect(selectRawIntervalDetail(state).interval.end).toStrictEqual(later);
  expect(selectRawAllInterval(state).interval.end).toStrictEqual(later);
  vi.useRealTimers();
});
