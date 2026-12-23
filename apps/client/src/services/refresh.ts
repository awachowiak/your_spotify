// A page left open asks for the same period again every minute (Wrapper), with
// an end a bit later. What it shows then stays until the new answer is there.
const MAX_MOVE_MS = 5 * 60 * 1000;

const isMoved = (before: unknown, after: unknown) =>
  before instanceof Date && after instanceof Date
    ? Math.abs(after.getTime() - before.getTime()) <= MAX_MOVE_MS
    : Object.is(before, after);

// Whether a request differs from the one before only by the time passed
export const isRefresh = (before: unknown[], after: unknown[]) =>
  before.length === after.length &&
  before.every((arg, i) => isMoved(arg, after[i]));

// The old value if nothing changed, so charts don't draw themselves again
export const keepIfEqual = <T>(prev: T, next: T) =>
  JSON.stringify(prev) === JSON.stringify(next) ? prev : next;
