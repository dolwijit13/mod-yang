import { describe, expect, it } from "vitest";
import {
  computeBarHeights,
  formatMomPercent,
  formatThaiMonth,
  isValidItemIdParam,
  isValidMonthParam,
  shiftMonth,
} from "@/lib/stats-format";

describe("stats-format helpers", () => {
  it("shifts YYYY-MM across year boundaries", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-06", -2)).toBe("2026-04");
  });

  it("formats Thai short month labels", () => {
    expect(formatThaiMonth("2026-12")).toBe("ธ.ค. 69");
    expect(formatThaiMonth("2026-12", true)).toBe("ธ.ค.");
  });

  it("formats MoM percentages and computes proportional bar heights", () => {
    expect(formatMomPercent(null)).toBeNull();
    expect(formatMomPercent(25)).toBe("+25%");
    expect(formatMomPercent(-12.5)).toBe("-12.5%");
    expect(computeBarHeights([0, 50, 100], 100)).toEqual([0, 50, 100]);
    expect(computeBarHeights([0, 50, 100], 100, 200)).toEqual([0, 25, 50]);
    expect(computeBarHeights([0, 0, 0], 100)).toEqual([0, 0, 0]);
  });

  it("validates query params strictly", () => {
    expect(isValidMonthParam("2026-12")).toBe(true);
    expect(isValidMonthParam("2026-13")).toBe(false);
    expect(isValidMonthParam("bad")).toBe(false);
    expect(isValidMonthParam(undefined)).toBe(false);

    expect(isValidItemIdParam("42")).toBe(true);
    expect(isValidItemIdParam("42abc")).toBe(false);
    expect(isValidItemIdParam("../1")).toBe(false);
    expect(isValidItemIdParam(undefined)).toBe(false);
  });
});
