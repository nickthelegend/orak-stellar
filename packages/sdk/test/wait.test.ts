// The waits a person picks from when an account opens, and how they are said. No network.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { describe, expect, it } from "vitest";
import { DAY, TRY_WAIT, WAITS, spoken } from "../src/index.js";

describe("the wait before a new Orak is in", () => {
  it("offers a minute to try it, and a day or more to keep", () => {
    expect(WAITS).toEqual([TRY_WAIT, DAY, 3 * DAY]);
    expect(WAITS.filter((w) => w < DAY)).toEqual([TRY_WAIT]);
  });
  it.each<[number, string]>([[60, "60 seconds"], [1, "1 second"], [0, "0 seconds"], [120, "2 minutes"], [5400, "2 hours"], [DAY - 1, "24 hours"], [DAY, "1 day"], [DAY + 1, "25 hours"], [2 * DAY, "2 days"], [3 * DAY, "3 days"]])("says %i seconds as %s", (secs, says) => {
    expect(spoken(secs).join(" ")).toBe(says);
  });
});
