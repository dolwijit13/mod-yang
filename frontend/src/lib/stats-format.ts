const THAI_SHORT_MONTHS = [
  "ม.ค.",
  "ก.พ.",
  "มี.ค.",
  "เม.ย.",
  "พ.ค.",
  "มิ.ย.",
  "ก.ค.",
  "ส.ค.",
  "ก.ย.",
  "ต.ค.",
  "พ.ย.",
  "ธ.ค.",
];

export function shiftMonth(month: string, delta: number): string {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!match) return month;
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const target = new Date(Date.UTC(year, monthIdx + delta, 1));
  const y = target.getUTCFullYear();
  const m = String(target.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export function formatThaiMonth(month: string, compact = false): string {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!match) return month;
  const year = Number(match[1]);
  const monthName = THAI_SHORT_MONTHS[Number(match[2]) - 1];
  const beShort = String((year + 543) % 100).padStart(2, "0");
  return compact ? monthName : `${monthName} ${beShort}`;
}

export function formatMomPercent(percent: number | null): string | null {
  if (percent === null || !Number.isFinite(percent)) return null;
  const prefix = percent > 0 ? "+" : "";
  return `${prefix}${percent.toFixed(1).replace(/\.0$/, "")}%`;
}

export function isValidMonthParam(value: string | undefined): value is string {
  return typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export function isValidItemIdParam(value: string | undefined): value is string {
  return typeof value === "string" && /^\d+$/.test(value);
}

export function computeBarHeights(
  values: number[],
  maxHeightPx: number,
  maxOverride?: number
): number[] {
  const maxVal = maxOverride !== undefined ? maxOverride : Math.max(...values, 0);
  if (maxVal <= 0) return values.map(() => 0);
  return values.map((val) => {
    if (val <= 0) return 0;
    return Math.max(4, Math.round((val / maxVal) * maxHeightPx));
  });
}
