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
  title = "ยอดซื้อ vs ยอดใช้ 6 เดือนล่าสุด",
}: SpendingTrendChartProps) {
  const chartHeight = 112;
  const maxValue = Math.max(
    ...points.flatMap((p) => [p.total_spend, p.estimated_usage_cost ?? 0]),
    0
  );
  const spendHeights = computeBarHeights(
    points.map((p) => p.total_spend),
    chartHeight,
    maxValue
  );
  const usageHeights = computeBarHeights(
    points.map((p) => p.estimated_usage_cost ?? 0),
    chartHeight,
    maxValue
  );
  const selectedPoint = points.find((p) => p.month === selectedMonth);

  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-[var(--ink)]">{title}</h2>
        <span className="text-[11px] text-[var(--muted)] tabular-nums">
          สูงสุด {formatBaht(maxValue)}
        </span>
      </div>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-3 text-[var(--muted)]">
          <span className="inline-flex items-center gap-1">
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm bg-[var(--accent)]" />
            ยอดซื้อ
          </span>
          <span className="inline-flex items-center gap-1">
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm bg-[var(--alert)]" />
            ยอดใช้ (ประเมิน)
          </span>
        </div>

        {selectedPoint && maxValue > 0 && (
          <span className="text-[var(--ink)] tabular-nums">
            {formatThaiMonth(selectedPoint.month)} · ซื้อ{" "}
            <strong>{formatBaht(selectedPoint.total_spend)}</strong> · ใช้{" "}
            <strong>
              {selectedPoint.estimated_usage_cost === null ||
              selectedPoint.estimated_usage_cost === undefined
                ? "N/A"
                : `~${formatBaht(selectedPoint.estimated_usage_cost)}`}
            </strong>
          </span>
        )}
      </div>

      {points.length === 0 || maxValue <= 0 ? (
        <p className="py-8 text-center text-xs text-[var(--muted)]">
          ยังไม่มีข้อมูลยอดซื้อหรือยอดใช้ในช่วง 6 เดือนล่าสุด
        </p>
      ) : (
        <div
          className="grid grid-cols-6 items-end gap-1 pt-2"
          style={{ minHeight: chartHeight + 36 }}
        >
          {points.map((point, index) => {
            const isSelected = point.month === selectedMonth;
            const spendHeight = spendHeights[index];
            const usageHeight = usageHeights[index];
            const usageText =
              point.estimated_usage_cost === null ||
              point.estimated_usage_cost === undefined
                ? "N/A"
                : formatBaht(point.estimated_usage_cost);

            return (
              <button
                key={point.month}
                type="button"
                onClick={() => onSelectMonth(point.month)}
                className={`group flex flex-col items-center gap-1.5 rounded-xl px-1 py-1.5 transition-colors focus:outline-none ${
                  isSelected ? "bg-[var(--bg)]" : "hover:bg-[var(--bg)]/60"
                }`}
                aria-label={`${formatThaiMonth(point.month)} ซื้อ ${formatBaht(point.total_spend)} ใช้ ${usageText}`}
              >
                <div
                  className={`flex w-full items-end justify-center gap-0.5 transition-opacity ${
                    isSelected ? "opacity-100" : "opacity-50 group-hover:opacity-80"
                  }`}
                  style={{ height: chartHeight }}
                >
                  <div
                    className="w-3 rounded-t-sm bg-[var(--accent)]"
                    style={{ height: Math.max(spendHeight, 2) }}
                  />
                  <div
                    className="w-3 rounded-t-sm bg-[var(--alert)]"
                    style={{ height: Math.max(usageHeight, 2) }}
                  />
                </div>
                <span
                  className={`text-[11px] ${
                    isSelected
                      ? "font-semibold text-[var(--ink)]"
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
