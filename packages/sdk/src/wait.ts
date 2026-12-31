// How long a new Orak waits before it takes the old one's place, and the old one can cancel. An account gets its wait when it
// opens, and keeps it: the contract has no call to change it. Copyright (c) 2026 Nivesh Gajengi. MIT License.
export const DAY = 86_400;
/** Long enough to watch the whole story, and far too short for an account to keep. */
export const TRY_WAIT = 60;
/** What a person picks from. An account to keep starts with a day. */
export const WAITS: readonly number[] = [TRY_WAIT, DAY, 3 * DAY];

/** A wait in the unit somebody would say it in. */
export function spoken(secs: number): [n: number, unit: string] {
  const [n, unit] = secs < 100 ? [Math.ceil(secs), "second"] : secs < 5400 ? [Math.ceil(secs / 60), "minute"] : secs < 2 * DAY && secs !== DAY ? [Math.ceil(secs / 3600), "hour"] : [Math.ceil(secs / DAY), "day"];
  return [n, n === 1 ? unit : unit + "s"];
}
