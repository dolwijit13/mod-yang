"use client";

import { formatQuantity } from "@/lib/stock-format";
import type { Item } from "@/lib/types";

interface ItemCardProps {
  item: Item;
  busy: boolean;
  onSelect: (item: Item) => void;
  onRestock: (item: Item) => void;
  onConsumeOne: (item: Item) => void;
}

export function ItemCard({
  item,
  busy,
  onSelect,
  onRestock,
  onConsumeOne,
}: ItemCardProps) {
  const isArchived = Boolean(item.archived_at);
  const isOut = item.stock_status === "out";
  const isLow = item.stock_status === "low";

  return (
    <article className="flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5 transition-colors">
      <button
        type="button"
        onClick={() => onSelect(item)}
        className="min-w-0 flex-1 text-left focus:outline-none"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <h2 className="truncate text-[15px] font-semibold text-[var(--ink)]">
            {item.name}
          </h2>
          {isArchived && (
            <span className="rounded-md bg-[var(--bg)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--muted)]">
              เก็บถาวร
            </span>
          )}
          {!isArchived && isOut && (
            <span className="rounded-md bg-[var(--alert)] px-1.5 py-0.5 text-[10px] font-semibold text-white">
              หมดแล้ว
            </span>
          )}
          {!isArchived && isLow && (
            <span className="rounded-md border border-[var(--alert)]/40 bg-[var(--alert-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--alert)]">
              ใกล้หมด
            </span>
          )}
        </div>

        <div className="mt-1 flex items-baseline gap-2">
          <span
            className={`text-lg font-semibold tabular-nums ${
              !isArchived && (isOut || isLow)
                ? "text-[var(--alert)]"
                : "text-[var(--ink)]"
            }`}
          >
            {formatQuantity(item.current_stock)}
          </span>
          <span className="text-xs text-[var(--muted)]">{item.base_unit}</span>
          {item.category_name && (
            <span className="truncate text-xs text-[var(--muted)]">
              · {item.category_name}
            </span>
          )}
        </div>

        <p className="mt-0.5 text-[11px] text-[var(--muted)]">
          {item.min_stock <= 0
            ? "เตือนตอนหมด (0)"
            : `เริ่มเตือนเมื่อเหลือ ≤ ${formatQuantity(item.min_stock)} ${item.base_unit}`}
          {item.default_pack_unit && item.default_pack_size
            ? ` · 1 ${item.default_pack_unit} = ${formatQuantity(item.default_pack_size)} ${item.base_unit}`
            : ""}
        </p>
      </button>

      {!isArchived && (
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            aria-label={`เติมสต็อก ${item.name}`}
            onClick={() => onRestock(item)}
            disabled={busy}
            className="flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--bg)] text-lg font-semibold text-[var(--accent)] transition-colors hover:border-[var(--accent)] disabled:opacity-50"
          >
            +
          </button>
          <button
            type="button"
            aria-label={`ตัดสต็อก ${item.name} 1 ${item.base_unit}`}
            onClick={() => onConsumeOne(item)}
            disabled={busy || item.current_stock <= 0}
            className="flex h-12 min-w-12 items-center justify-center rounded-xl bg-[var(--accent)] px-3 text-sm font-semibold tabular-nums text-white transition-colors hover:bg-[var(--accent-hover)] disabled:bg-[var(--border)] disabled:text-[var(--muted)]"
          >
            -1
          </button>
        </div>
      )}
    </article>
  );
}
