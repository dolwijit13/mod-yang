import { describe, expect, it } from "vitest";
import {
  addDaysToIsoDate,
  addMonthsToIsoDate,
  addYearsToIsoDate,
  formatLocalDate,
  isValidIanaTimezone,
  localMidnightToUtc,
  parseIsoDateStrict,
} from "@/server/time";
import { computeNextDueDate } from "@/server/services/reminders";

describe("server/time & reminder recurrence math", () => {
  it("validates IANA timezones", () => {
    expect(isValidIanaTimezone("Asia/Bangkok")).toBe(true);
    expect(isValidIanaTimezone("UTC")).toBe(true);
    expect(isValidIanaTimezone("America/New_York")).toBe(true);
    expect(isValidIanaTimezone("Not/A_Zone")).toBe(false);
    expect(isValidIanaTimezone("")).toBe(false);
  });

  it("converts Asia/Bangkok local midnight to exact UTC instant", () => {
    const utc = localMidnightToUtc(2026, 12, 1, "Asia/Bangkok");
    expect(utc.toISOString()).toBe("2026-11-30T17:00:00.000Z");
    expect(formatLocalDate(new Date("2026-11-30T17:00:00.000Z"), "Asia/Bangkok")).toBe(
      "2026-12-01"
    );
    expect(formatLocalDate(new Date("2026-11-30T16:59:59.000Z"), "Asia/Bangkok")).toBe(
      "2026-11-30"
    );
  });

  it("strictly parses ISO dates and rejects invalid calendar dates", () => {
    expect(parseIsoDateStrict("2026-02-28")).toBe("2026-02-28");
    expect(() => parseIsoDateStrict("2026-02-30")).toThrow();
    expect(() => parseIsoDateStrict("2026/02/28")).toThrow();
  });

  it("clamps end-of-month and leap-day dates matching Rails Date#advance", () => {
    expect(addDaysToIsoDate("2026-12-31", 1)).toBe("2027-01-01");
    expect(addMonthsToIsoDate("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonthsToIsoDate("2026-01-31", 2)).toBe("2026-03-31");
    expect(addYearsToIsoDate("2024-02-29", 1)).toBe("2025-02-28");
    expect(addYearsToIsoDate("2024-02-29", 4)).toBe("2028-02-29");
  });

  it("advances overdue recurring reminders past reference_date", () => {
    expect(
      computeNextDueDate({ recurrence: "weekly", next_due_date: "2026-01-01" }, "2026-01-10")
    ).toBe("2026-01-15");
    expect(
      computeNextDueDate({ recurrence: "monthly", next_due_date: "2026-01-31" }, "2026-02-28")
    ).toBe("2026-03-31");
    expect(
      computeNextDueDate({ recurrence: "once", next_due_date: "2026-01-01" }, "2026-01-01")
    ).toBeNull();
  });
});
