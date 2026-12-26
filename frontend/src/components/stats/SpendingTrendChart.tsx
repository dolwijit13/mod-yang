"use client";

import { formatBaht } from "@/lib/stock-format";
import { computeBarHeights, formatThaiMonth } from "@/lib/stats-format";
import type { TrendMonthPoint } from "@/lib/stats-types";

interface SpendingTrendChartProps {
  points: TrendMonthPoint[];
  selectedMonth: string;
  onSelectMonth: (month: string) => void;
  title?: string;
}

export function SpendingTrendChart({
  points,
  selectedMonth,
  onSelectMonth,
  title = "แนวโน้มยอดซื้อ 6 เดือนล่าสุด",
}: SpendingTrendChartProps) {
  const chartHeight = 112;
  const heights = computeBarHeights(
    points.map((p) => p.total_spend),
    chartHeight
  );
  const maxSpend = Math.max(...points.map((p) => p.total_spend), 0);

  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-[var(--ink)]">
          {title}
        </h2>
        <span className="text-[11px] text-[var(--muted)] tabular-nums">
          สูงสุด {formatBaht(maxSpend)}
        </span>
      </div>

      {points.length === 0 || maxSpend <= 0 ? (
        <p className="py-8 text-center text-xs text-[var(--muted)]">
          ยังไม่มีข้อมูลยอดซื้อแบบระบุราคาในช่วง 6 เดือนล่าสุด
        </p>
      ) : (
        <div
          className="grid grid-cols-6 items-end gap-2 pt-2"
          style={{ minHeight: chartHeight + 48 }}
        >
          {points.map((point, index) => {
            const isSelected = point.month === selectedMonth;
            const barHeight = heights[index];
            return (
              <button
                key={point.month}
                type="button"
                onClick={() => onSelectMonth(point.month)}
                className="group flex flex-col items-center gap-1.5 focus:outline-none"
                aria-label={`${formatThaiMonth(point.month)} ${formatBaht(point.total_spend)}`}
              >
                <span className="text-[10px] font-medium tabular-nums text-[var(--muted)]">
                  {point.total_spend > 0
                    ? point.total_spend >= 1000
                      ? `${(point.total_spend / 1000).toFixed(1)}k`
                      : Math.round(point.total_spend)
                    : "-"}
                </span>
                <div
                  className="flex w-full items-end justify-center"
                  style={{ height: chartHeight }}
                >
                  <div
                    className={`w-full max-w-8 rounded-t-md transition-colors ${
                      isSelected
                        ? "bg-[var(--accent)]"
                        : "bg-[#D8D7D0] group-hover:bg-[var(--accent)]/60"
                    }`}
                    style={{ height: Math.max(barHeight, 2) }}
                  />
                </div>
                <span
                  className={`text-[11px] ${
                    isSelected
                      ? "font-semibold text-[var(--accent)]"
                      : "text-[var(--muted)]"
                  }`}
                >
                  {formatThaiMonth(point.month, true)}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
