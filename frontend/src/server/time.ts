import { ValidationError } from "./errors";

export const DEFAULT_TIMEZONE = "Asia/Bangkok";

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const YEAR_MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function isValidIanaTimezone(tz: string): boolean {
  const trimmed = tz.trim();
  if (!trimmed) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

export function resolveTimezone(tz: string | null | undefined): string {
  if (tz && isValidIanaTimezone(tz)) {
    return tz.trim();
  }
  return DEFAULT_TIMEZONE;
}

function getZonedParts(date: Date, timeZone: string): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
} {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });

  const parts = fmt.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => {
    const val = parts.find((p) => p.type === type)?.value;
    return Number(val ?? "0");
  };

  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour") === 24 ? 0 : get("hour"),
    minute: get("minute"),
    second: get("second"),
  };
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function pad4(n: number): string {
  return String(n).padStart(4, "0");
}

/**
 * Returns YYYY-MM-DD in the given IANA timezone.
 */
export function formatLocalDate(date: Date, timeZone: string): string {
  const tz = resolveTimezone(timeZone);
  const p = getZonedParts(date, tz);
  return `${pad4(p.year)}-${pad2(p.month)}-${pad2(p.day)}`;
}

/**
 * Returns YYYY-MM in the given IANA timezone.
 */
export function formatLocalYearMonth(date: Date, timeZone: string): string {
  const tz = resolveTimezone(timeZone);
  const p = getZonedParts(date, tz);
  return `${pad4(p.year)}-${pad2(p.month)}`;
}

/**
 * Converts a wall-clock local midnight (YYYY-MM-DD 00:00:00) in `timeZone`
 * into its exact UTC Date instant.
 */
export function localMidnightToUtc(
  year: number,
  month1Based: number,
  day: number,
  timeZone: string
): Date {
  const tz = resolveTimezone(timeZone);
  const targetWallMs = Date.UTC(year, month1Based - 1, day, 0, 0, 0);

  const computeOffset = (utcMs: number): number => {
    const p = getZonedParts(new Date(utcMs), tz);
    const renderedWallMs = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    return renderedWallMs - utcMs;
  };

  const firstOffset = computeOffset(targetWallMs);
  const firstGuess = targetWallMs - firstOffset;
  const secondOffset = computeOffset(firstGuess);
  return new Date(targetWallMs - secondOffset);
}

export function parseYearMonth(
  rawMonth: string | null | undefined,
  timeZone: string,
  now: Date
): { year: number; month: number; key: string } {
  const trimmed = rawMonth?.trim() ?? "";
  if (!trimmed) {
    const p = getZonedParts(now, resolveTimezone(timeZone));
    return { year: p.year, month: p.month, key: `${pad4(p.year)}-${pad2(p.month)}` };
  }

  const match = YEAR_MONTH_RE.exec(trimmed);
  if (!match) {
    throw new ValidationError("รูปแบบเดือนต้องเป็น YYYY-MM");
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  return { year, month, key: trimmed };
}

export function shiftYearMonth(
  year: number,
  month1Based: number,
  deltaMonths: number
): { year: number; month: number; key: string } {
  const totalMonths = year * 12 + (month1Based - 1) + deltaMonths;
  const nextYear = Math.floor(totalMonths / 12);
  const nextMonth = ((totalMonths % 12) + 12) % 12 + 1;
  return {
    year: nextYear,
    month: nextMonth,
    key: `${pad4(nextYear)}-${pad2(nextMonth)}`,
  };
}

export function parseIsoDateStrict(raw: unknown): string {
  const str = typeof raw === "string" ? raw.trim() : "";
  const match = ISO_DATE_RE.exec(str);
  if (!match) {
    throw new ValidationError("วันที่ครบกำหนดไม่ถูกต้อง");
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() + 1 !== month ||
    probe.getUTCDate() !== day
  ) {
    throw new ValidationError("วันที่ครบกำหนดไม่ถูกต้อง");
  }
  return str;
}

function splitIsoDate(isoDate: string): { year: number; month: number; day: number } {
  const match = ISO_DATE_RE.exec(isoDate);
  if (!match) {
    throw new Error(`Invalid ISO date: ${isoDate}`);
  }
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

export function addDaysToIsoDate(isoDate: string, days: number): string {
  const { year, month, day } = splitIsoDate(isoDate);
  const d = new Date(Date.UTC(year, month - 1, day + days));
  return `${pad4(d.getUTCFullYear())}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

function daysInMonth(year: number, month1Based: number): number {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

/**
 * Matches Rails `Date#advance(months: n)` with end-of-month clamping.
 */
export function addMonthsToIsoDate(isoDate: string, months: number): string {
  const { year, month, day } = splitIsoDate(isoDate);
  const shifted = shiftYearMonth(year, month, months);
  const clampedDay = Math.min(day, daysInMonth(shifted.year, shifted.month));
  return `${pad4(shifted.year)}-${pad2(shifted.month)}-${pad2(clampedDay)}`;
}

/**
 * Matches Rails `Date#advance(years: n)` with Feb 29 -> Feb 28 clamping.
 */
export function addYearsToIsoDate(isoDate: string, years: number): string {
  const { year, month, day } = splitIsoDate(isoDate);
  const targetYear = year + years;
  const clampedDay = Math.min(day, daysInMonth(targetYear, month));
  return `${pad4(targetYear)}-${pad2(month)}-${pad2(clampedDay)}`;
}

export function formatDDMMYYYY(isoDate: string): string {
  const { year, month, day } = splitIsoDate(isoDate);
  return `${pad2(day)}/${pad2(month)}/${pad4(year)}`;
}

/**
 * Formats a Date as ISO-8601 UTC without fractional seconds (matching Rails `Time#iso8601`).
 */
export function toIso8601(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, "Z");
}
