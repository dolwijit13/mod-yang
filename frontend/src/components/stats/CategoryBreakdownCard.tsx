"use client";

import { formatBaht } from "@/lib/stock-format";
import type { CategorySpendRow } from "@/lib/stats-types";

interface CategoryBreakdownCardProps {
  rows: CategorySpendRow[];
}

export function CategoryBreakdownCard({ rows }: CategoryBreakdownCardProps) {
  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
      <h2 className="mb-3 text-sm font-semibold text-[var(--ink)]">
        ยอดซื้อแยกตามหมวดหมู่
      </h2>

      {rows.length === 0 ? (
        <p className="py-4 text-center text-xs text-[var(--muted)]">
          ไม่มีรายการซื้อแบบระบุราคาในเดือนนี้
        </p>
      ) : (
        <ul className="space-y-3">
          {rows.map((row) => (
            <li key={row.category_id ?? "uncategorized"} className="space-y-1">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="truncate font-medium text-[var(--ink)]">
                  {row.category_name}
                  <span className="ml-1.5 text-[var(--muted)]">
                    ({row.tx_count} ครั้ง)
                  </span>
                </span>
                <span className="shrink-0 font-semibold tabular-nums text-[var(--ink)]">
                  {formatBaht(row.amount)}{" "}
                  <span className="font-normal text-[var(--muted)]">
                    {row.percent}%
                  </span>
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg)]">
                <div
                  className="h-full rounded-full bg-[var(--accent)]"
                  style={{ width: `${Math.min(100, Math.max(2, row.percent))}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
