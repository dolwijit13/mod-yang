"use client";

import { useState } from "react";
import { apiFetch } from "@/lib/client-api";
import { formatBaht, formatQuantity } from "@/lib/stock-format";
import {
  formatMomPercent,
  formatThaiMonth,
  shiftMonth,
} from "@/lib/stats-format";
import type {
  InsightsResponse,
  MonthlySummaryResponse,
  SpendingTrendsResponse,
} from "@/lib/stats-types";
import { CategoryBreakdownCard } from "./CategoryBreakdownCard";
import { SpendingTrendChart } from "./SpendingTrendChart";

interface StatsWorkspaceProps {
  initialMonthly: MonthlySummaryResponse;
  initialTrends: SpendingTrendsResponse;
  initialInsights: InsightsResponse;
}

export function StatsWorkspace({
  initialMonthly,
  initialTrends,
  initialInsights,
}: StatsWorkspaceProps) {
  const [monthly, setMonthly] = useState<MonthlySummaryResponse>(initialMonthly);
  const [loadingMonth, setLoadingMonth] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function selectMonth(nextMonth: string) {
    setLoadingMonth(true);
    setError(null);
    try {
      const res = await apiFetch(
        `/api/v1/stats/monthly?month=${encodeURIComponent(nextMonth)}`
      );
      if (!res.ok) {
        setError("โหลดข้อมูลเดือนที่เลือกไม่สำเร็จ");
        return;
      }
      const data = (await res.json()) as MonthlySummaryResponse;
      setMonthly(data);
    } catch {
      setError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
    } finally {
      setLoadingMonth(false);
    }
  }

  const momLabel = formatMomPercent(monthly.mom_percent);

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--ink)]">
            สถิติและ Insights
          </h1>
          <p className="text-xs text-[var(--muted)]">
            คำนวณจากยอดซื้อจริง ({monthly.timezone})
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1">
          <button
            type="button"
            aria-label="เดือนก่อนหน้า"
            disabled={loadingMonth}
            onClick={() => void selectMonth(shiftMonth(monthly.month, -1))}
            className="rounded-lg px-2 py-1 text-sm text-[var(--ink)] hover:bg-[var(--bg)] disabled:opacity-50"
          >
            ‹
          </button>
          <span className="min-w-16 text-center text-xs font-semibold tabular-nums text-[var(--ink)]">
            {formatThaiMonth(monthly.month)}
          </span>
          <button
            type="button"
            aria-label="เดือนถัดไป"
            disabled={loadingMonth}
            onClick={() => void selectMonth(shiftMonth(monthly.month, 1))}
            className="rounded-lg px-2 py-1 text-sm text-[var(--ink)] hover:bg-[var(--bg)] disabled:opacity-50"
          >
            ›
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-[var(--alert-soft)] px-3 py-2 text-xs text-[var(--alert)]">
          {error}
        </p>
      )}

      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <p className="text-xs text-[var(--muted)]">
          ยอดซื้อรวมเดือน {formatThaiMonth(monthly.month)}
        </p>
        <div className="mt-1 flex flex-wrap items-baseline gap-2">
          <span className="text-3xl font-semibold tracking-tight tabular-nums text-[var(--ink)]">
            {formatBaht(monthly.total_spend)}
          </span>
          {momLabel && (
            <span
              className={`rounded-md px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                monthly.mom_delta > 0
                  ? "bg-[var(--alert-soft)] text-[var(--alert)]"
                  : "bg-[var(--accent)]/10 text-[var(--accent)]"
              }`}
            >
              {momLabel} เทียบเดือนก่อน
            </span>
          )}
        </div>

        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--muted)] tabular-nums">
          <span>ซื้อ {monthly.known_tx_count} ครั้ง</span>
          {monthly.free_tx_count > 0 && (
            <span>ฟรี {monthly.free_tx_count} ครั้ง</span>
          )}
          <span>หยิบใช้ {monthly.out_tx_count} ครั้ง</span>
        </div>

        {monthly.excluded_na_count > 0 && (
          <p className="mt-3 rounded-lg bg-[var(--bg)] px-3 py-2 text-xs text-[var(--muted)]">
            ไม่รวม <strong>{monthly.excluded_na_count} รายการ</strong> ที่ระบุราคาเป็น N/A
          </p>
        )}
      </div>

      <SpendingTrendChart
        points={initialTrends.months}
        selectedMonth={monthly.month}
        onSelectMonth={(month) => void selectMonth(month)}
      />

      <CategoryBreakdownCard rows={monthly.by_category} />

      {monthly.top_items.length > 0 && (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <h2 className="mb-3 text-sm font-semibold text-[var(--ink)]">
            ใช้จ่ายสูงสุดเดือนนี้
          </h2>
          <ul className="divide-y divide-[var(--border)]">
            {monthly.top_items.map((item) => (
              <li
                key={item.item_id}
                className="flex items-center justify-between gap-2 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium text-[var(--ink)]">
                    {item.item_name}
                  </p>
                  <p className="text-[11px] text-[var(--muted)] tabular-nums">
                    {formatQuantity(item.total_qty)} {item.base_unit} · {item.purchase_count} ครั้ง
                  </p>
                </div>
                <span className="shrink-0 font-semibold tabular-nums text-[var(--ink)]">
                  {formatBaht(item.total_spend)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-[var(--ink)]">
            คาดการณ์วันหมด (Burn Rate)
          </h2>
          <span className="text-[11px] text-[var(--muted)]">
            จาก {initialInsights.window_days} วันล่าสุด
          </span>
        </div>

        {initialInsights.runout_predictions.length === 0 ? (
          <p className="py-3 text-center text-xs text-[var(--muted)]">
            ยังไม่มีประวัติการตัดสต็อกเพียงพอสำหรับคำนวณ
          </p>
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {initialInsights.runout_predictions.map((row) => (
              <li
                key={row.item_id}
                className="flex items-center justify-between gap-2 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium text-[var(--ink)]">
                    {row.item_name}
                  </p>
                  <p className="text-[11px] text-[var(--muted)] tabular-nums">
                    เหลือ {formatQuantity(row.current_stock)} {row.base_unit} · เฉลี่ย{" "}
                    {row.daily_burn_rate.toFixed(2)} {row.base_unit}/วัน
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-md px-2 py-1 text-[11px] font-semibold tabular-nums ${
                    row.estimated_days_remaining <= 7
                      ? "bg-[var(--alert-soft)] text-[var(--alert)]"
                      : "bg-[var(--bg)] text-[var(--ink)]"
                  }`}
                >
                  ~{row.estimated_days_remaining} วัน
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <h2 className="mb-3 text-sm font-semibold text-[var(--ink)]">
          ราคาต่อหน่วยเทียบครั้งก่อน
        </h2>

        {initialInsights.price_changes.length === 0 ? (
          <p className="py-3 text-center text-xs text-[var(--muted)]">
            ต้องมีประวัติซื้อแบบระบุราคาอย่างน้อย 2 ครั้งต่อรายการ
          </p>
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {initialInsights.price_changes.map((row) => (
              <li
                key={row.item_id}
                className="flex items-center justify-between gap-2 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium text-[var(--ink)]">
                    {row.item_name}
                    {row.latest_brand_name && (
                      <span className="ml-1.5 font-normal text-[var(--muted)]">
                        ({row.latest_brand_name}
                        {row.latest_variant_name ? ` · ${row.latest_variant_name}` : ""})
                      </span>
                    )}
                  </p>
                  <p className="text-[11px] text-[var(--muted)] tabular-nums">
                    {formatBaht(row.previous_unit_price)} →{" "}
                    {formatBaht(row.latest_unit_price)} / {row.base_unit}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                    row.delta > 0
                      ? "bg-[var(--alert-soft)] text-[var(--alert)]"
                      : "bg-[var(--accent)]/10 text-[var(--accent)]"
                  }`}
                >
                  {formatMomPercent(row.delta_percent)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
