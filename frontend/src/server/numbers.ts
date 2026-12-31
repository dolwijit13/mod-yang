import { ValidationError } from "./errors";

const DECIMAL_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;

export function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  const rounded = Math.round((value + Number.EPSILON) * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function toNumber(value: string | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function toNullableNumber(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

export function toNumericString(value: number, scale = 2): string {
  return roundTo(value, scale).toFixed(scale);
}

export function parseStrictDecimal(raw: unknown, fieldLabel: string): number {
  if (raw === null || raw === undefined) {
    throw new ValidationError(`กรุณาระบุ${fieldLabel}`);
  }
  const str = String(raw).trim();
  if (!str) {
    throw new ValidationError(`กรุณาระบุ${fieldLabel}`);
  }
  if (!DECIMAL_RE.test(str)) {
    throw new ValidationError(`${fieldLabel}ต้องเป็นตัวเลข`);
  }
  const num = Number(str);
  if (!Number.isFinite(num)) {
    throw new ValidationError(`${fieldLabel}ต้องเป็นตัวเลข`);
  }
  return num;
}

export function formatQty(value: number): string {
  if (Number.isInteger(value) || Math.abs(value % 1) < 1e-9) {
    return String(Math.round(value));
  }
  return value.toFixed(2).replace(/\.?0+$/, "");
}
