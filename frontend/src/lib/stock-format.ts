import type { StockInPriceStatus } from "./types";

export function formatQuantity(value: number): string {
  if (!Number.isFinite(value)) return "0";
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/\.?0+$/, "");
}

export function formatBaht(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "N/A";
  const hasDecimals = !Number.isInteger(Math.round(value * 100) / 100);
  return `฿${value.toLocaleString("en-US", {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}

export function computeRestockPreview(
  inputQty: number,
  multiplier: number,
  priceStatus: StockInPriceStatus,
  totalPriceInput: string
): { baseQty: number; unitPrice: number | null } {
  const safeQty = Number.isFinite(inputQty) && inputQty > 0 ? inputQty : 0;
  const safeMult = Number.isFinite(multiplier) && multiplier > 0 ? multiplier : 1;
  const baseQty = Math.round(safeQty * safeMult * 100) / 100;

  if (priceStatus === "unknown" || baseQty <= 0) {
    return { baseQty, unitPrice: null };
  }
  if (priceStatus === "free") {
    return { baseQty, unitPrice: 0 };
  }

  const parsedTotal = Number(totalPriceInput);
  if (!totalPriceInput.trim() || !Number.isFinite(parsedTotal) || parsedTotal < 0) {
    return { baseQty, unitPrice: null };
  }

  const unitPrice = Math.round((parsedTotal / baseQty) * 10000) / 10000;
  return { baseQty, unitPrice };
}

export function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("th-TH", {
    day: "numeric",
    month: "short",
    year: "2-digit",
  });
}

export function toLocalDateInputValue(date = new Date()): string {
  const offsetMs = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 10);
}
