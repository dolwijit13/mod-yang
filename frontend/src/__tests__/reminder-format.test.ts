import { describe, expect, it } from "vitest";
import {
  formatDueStatus,
  formatRecurrenceLabel,
  formatThaiDate,
} from "@/lib/reminder-format";

describe("reminder-format helpers", () => {
  it("formats recurrence labels in Thai", () => {
    expect(formatRecurrenceLabel("once")).toBe("ครั้งเดียว");
    expect(formatRecurrenceLabel("weekly")).toBe("รายสัปดาห์");
    expect(formatRecurrenceLabel("monthly")).toBe("รายเดือน");
    expect(formatRecurrenceLabel("yearly")).toBe("รายปี");
  });

  it("formats relative due status accurately", () => {
    expect(formatDueStatus("2026-12-25", "2026-12-27")).toBe("เกินกำหนด 2 วัน");
    expect(formatDueStatus("2026-12-27", "2026-12-27")).toBe("ครบกำหนดวันนี้");
    expect(formatDueStatus("2026-12-28", "2026-12-27")).toBe("ครบกำหนดพรุ่งนี้");
    expect(formatDueStatus("2027-01-01", "2026-12-27")).toBe("อีก 5 วัน");
  });

  it("formats ISO dates into concise Thai dates", () => {
    expect(formatThaiDate("2026-12-25")).toBe("25 ธ.ค. 69");
    expect(formatThaiDate("2027-01-05")).toBe("5 ม.ค. 70");
  });
});
