"use client";

import { formatBaht } from "@/lib/stock-format";
import type { CategorySpendRow } from "@/lib/stats-types";

interface CategoryBreakdownCardProps {
  rows: CategorySpendRow[];
}

export function CategoryBreakdownCard({ rows }: CategoryBreakdownCardProps) {
  const maxAmount = Math.max(
    ...rows.flatMap((r) => [r.amount, r.usage_amount]),
    0
  );

  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-[var(--ink)]">
          แยกตามหมวดหมู่ (ซื้อ vs ใช้)
        </h2>
        <div className="flex items-center gap-2.5 text-[10px] text-[var(--muted)]">
          <span className="inline-flex items-center gap-1">
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[var(--accent)]" />
            ซื้อ
          </span>
          <span className="inline-flex items-center gap-1">
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[var(--alert)]" />
            ใช้ (ประเมิน)
          </span>
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="py-4 text-center text-xs text-[var(--muted)]">
          ไม่มีรายการซื้อหรือหยิบใช้ที่ระบุราคาในเดือนนี้
        </p>
      ) : (
        <ul className="space-y-3.5">
          {rows.map((row) => {
            const spendWidth =
              maxAmount > 0 && row.amount > 0
                ? Math.min(100, Math.max(2, (row.amount / maxAmount) * 100))
                : 0;
            const usageWidth =
              maxAmount > 0 && row.usage_amount > 0
                ? Math.min(100, Math.max(2, (row.usage_amount / maxAmount) * 100))
                : 0;

            return (
              <li key={row.category_id ?? "uncategorized"} className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="truncate font-medium text-[var(--ink)]">
                    {row.category_name}
                  </span>
                  <span className="shrink-0 space-x-2 text-[11px] tabular-nums">
                    <span className="font-semibold text-[var(--accent)]">
                      ซื้อ {formatBaht(row.amount)}
                    </span>
                    <span className="font-semibold text-[var(--alert)]">
                      ใช้ ~{formatBaht(row.usage_amount)}
                    </span>
                  </span>
                </div>
                <div className="space-y-1">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg)]">
                    <div
                      className="h-full rounded-full bg-[var(--accent)]"
                      style={{ width: `${spendWidth}%` }}
                    />
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg)]">
                    <div
                      className="h-full rounded-full bg-[var(--alert)]"
                      style={{ width: `${usageWidth}%` }}
                    />
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
