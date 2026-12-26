"use client";

import { useCallback, useState } from "react";
import { SearchableCombobox } from "@/components/ui/SearchableCombobox";
import { apiFetch } from "@/lib/client-api";
import type { ComboboxOption, ComboboxValue } from "@/lib/combobox";
import { formatBaht, formatQuantity } from "@/lib/stock-format";
import {
  formatMomPercent,
  formatThaiMonth,
  shiftMonth,
} from "@/lib/stats-format";
import type {
  InsightsResponse,
  ItemStatsResponse,
  MonthlySummaryResponse,
  SpendingTrendsResponse,
} from "@/lib/stats-types";
import type { Item } from "@/lib/types";
import { CategoryBreakdownCard } from "./CategoryBreakdownCard";
import { ItemStatsView } from "./ItemStatsView";
import { SpendingTrendChart } from "./SpendingTrendChart";

interface StatsWorkspaceProps {
  initialMonthly: MonthlySummaryResponse;
  initialTrends: SpendingTrendsResponse;
  initialInsights: InsightsResponse;
  initialItemStats?: ItemStatsResponse | null;
}

export function StatsWorkspace({
  initialMonthly,
  initialTrends,
  initialInsights,
  initialItemStats = null,
}: StatsWorkspaceProps) {
  const [monthly, setMonthly] = useState<MonthlySummaryResponse>(initialMonthly);
  const [itemStats, setItemStats] = useState<ItemStatsResponse | null>(initialItemStats);
  const [topTab, setTopTab] = useState<"spend" | "usage">("spend");
  const [searchValue, setSearchValue] = useState<ComboboxValue<Item>>({
    id: null,
    label: "",
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeMonth = itemStats ? itemStats.month_summary.month : monthly.month;
  const activeTimezone = itemStats ? itemStats.timezone : monthly.timezone;

  const fetchItemOptions = useCallback(
    async (query: string): Promise<ComboboxOption<Item>[]> => {
      const res = await apiFetch(
        `/api/v1/items/suggest?q=${encodeURIComponent(query.trim())}`
      );
      if (!res.ok) return [];
      const data = (await res.json()) as { items: Item[] };
      return data.items.map((item) => ({
        id: item.id,
        label: item.name,
        subtitle: `คงเหลือ ${formatQuantity(item.current_stock)} ${item.base_unit}`,
        badge: item.archived_at ? "เก็บแล้ว" : item.base_unit,
        data: item,
      }));
    },
    []
  );

  function syncUrl(itemId: number | null, month: string) {
    if (typeof window === "undefined") return;
    if (itemId !== null) {
      window.history.replaceState(
        null,
        "",
        `/stats?item_id=${encodeURIComponent(String(itemId))}&month=${encodeURIComponent(month)}`
      );
    } else {
      window.history.replaceState(null, "", "/stats");
    }
  }

  async function selectMonthly(nextMonth: string) {
    setLoading(true);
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
      setLoading(false);
    }
  }

  async function loadItemStats(itemId: number, month: string) {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch(
        `/api/v1/stats/items/${encodeURIComponent(String(itemId))}?month=${encodeURIComponent(month)}`
      );
      if (!res.ok) {
        setError("โหลดสถิติรายไอเทมไม่สำเร็จ");
        return;
      }
      const data = (await res.json()) as ItemStatsResponse;
      setItemStats(data);
      setSearchValue({ id: null, label: "" });
      syncUrl(itemId, data.month_summary.month);
    } catch {
      setError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
    } finally {
      setLoading(false);
    }
  }

  async function selectMonth(nextMonth: string) {
    if (itemStats) {
      await loadItemStats(itemStats.item.id, nextMonth);
    } else {
      await selectMonthly(nextMonth);
    }
  }

  async function handleBackToOverview() {
    const monthToKeep = itemStats?.month_summary.month ?? monthly.month;
    setItemStats(null);
    setSearchValue({ id: null, label: "" });
    setError(null);
    syncUrl(null, monthToKeep);
    if (monthToKeep !== monthly.month) {
      await selectMonthly(monthToKeep);
    }
  }

  function handleComboboxChange(next: ComboboxValue<Item>) {
    setSearchValue(next);
    if (next.id !== null) {
      void loadItemStats(next.id, activeMonth);
    }
  }

  const momLabel = formatMomPercent(monthly.mom_percent);
  const usageMomLabel = formatMomPercent(monthly.usage_mom_percent);

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--ink)]">
            สถิติและ Insights
          </h1>
          <p className="text-xs text-[var(--muted)]">
            คำนวณจากยอดซื้อจริง ({activeTimezone})
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1">
          <button
            type="button"
            aria-label="เดือนก่อนหน้า"
            disabled={loading}
            onClick={() => void selectMonth(shiftMonth(activeMonth, -1))}
            className="rounded-lg px-2 py-1 text-sm text-[var(--ink)] hover:bg-[var(--bg)] disabled:opacity-50"
          >
            ‹
          </button>
          <span className="min-w-16 text-center text-xs font-semibold tabular-nums text-[var(--ink)]">
            {formatThaiMonth(activeMonth)}
          </span>
          <button
            type="button"
            aria-label="เดือนถัดไป"
            disabled={loading}
            onClick={() => void selectMonth(shiftMonth(activeMonth, 1))}
            className="rounded-lg px-2 py-1 text-sm text-[var(--ink)] hover:bg-[var(--bg)] disabled:opacity-50"
          >
            ›
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5">
        <SearchableCombobox<Item>
          label="ดูสถิติรายไอเทม"
          placeholder="ค้นหาชื่อของใช้ เช่น ทิชชู่ สบู่..."
          value={searchValue}
          onChange={handleComboboxChange}
          fetchOptions={fetchItemOptions}
          allowCreate={false}
          showMatchedBadge={false}
          emptyText="ไม่พบรายการที่ตรงกัน"
        />
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-xl bg-[var(--alert-soft)] px-3 py-2 text-xs text-[var(--alert)]"
        >
          {error}
        </p>
      )}

      {itemStats ? (
        <ItemStatsView
          stats={itemStats}
          onBack={() => void handleBackToOverview()}
          onSelectMonth={(month) => void selectMonth(month)}
        />
      ) : (
        <>
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <p className="mb-3 text-xs text-[var(--muted)]">
              สรุปเดือน {formatThaiMonth(monthly.month)}
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-[var(--bg)] p-3">
                <p className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--muted)]">
                  <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[var(--accent)]" />
                  ยอดซื้อ
                </p>
                <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-[var(--ink)]">
                  {formatBaht(monthly.total_spend)}
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] tabular-nums">
                  {momLabel && (
                    <span
                      className={`rounded px-1.5 py-0.5 font-semibold ${
                        monthly.mom_delta > 0
                          ? "bg-[var(--alert-soft)] text-[var(--alert)]"
                          : "bg-[var(--accent)]/10 text-[var(--accent)]"
                      }`}
                    >
                      {momLabel}
                    </span>
                  )}
                  <span className="text-[var(--muted)]">
                    ซื้อ {monthly.known_tx_count} ครั้ง
                    {monthly.free_tx_count > 0 ? ` · ฟรี ${monthly.free_tx_count}` : ""}
                  </span>
                </div>
              </div>

              <div className="rounded-xl bg-[var(--bg)] p-3">
                <p className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--muted)]">
                  <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[var(--alert)]" />
                  ยอดใช้ (ประเมิน)
                </p>
                <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-[var(--ink)]">
                  ~{formatBaht(monthly.total_usage_cost)}
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] tabular-nums">
                  {usageMomLabel && (
                    <span
                      className={`rounded px-1.5 py-0.5 font-semibold ${
                        monthly.usage_mom_delta > 0
                          ? "bg-[var(--alert-soft)] text-[var(--alert)]"
                          : "bg-[var(--accent)]/10 text-[var(--accent)]"
                      }`}
                    >
                      {usageMomLabel}
                    </span>
                  )}
                  <span className="text-[var(--muted)]">
                    หยิบใช้ {monthly.out_tx_count} ครั้ง
                  </span>
                </div>
              </div>
            </div>

            {monthly.excluded_na_count > 0 && (
              <p className="mt-3 rounded-lg bg-[var(--bg)] px-3 py-2 text-xs text-[var(--muted)]">
                ยอดซื้อไม่รวม <strong>{monthly.excluded_na_count} รายการ</strong> ที่ระบุราคาเป็น N/A
              </p>
            )}
            {monthly.unpriced_out_tx_count > 0 && (
              <p className="mt-2 rounded-lg bg-[var(--bg)] px-3 py-2 text-xs text-[var(--muted)]">
                ยอดใช้ไม่รวม <strong>{monthly.unpriced_out_tx_count} ครั้ง</strong> ที่ยังไม่มีประวัติราคาซื้อ
              </p>
            )}
          </div>

          <SpendingTrendChart
            points={initialTrends.months}
            selectedMonth={monthly.month}
            onSelectMonth={(month) => void selectMonth(month)}
          />

          <CategoryBreakdownCard rows={monthly.by_category} />

          {(monthly.top_items.length > 0 || monthly.top_usage_items.length > 0) && (
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[var(--ink)]">
                  อันดับสูงสุดเดือนนี้
                </h2>
                <div className="flex gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-0.5">
                  <button
                    type="button"
                    onClick={() => setTopTab("spend")}
                    className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                      topTab === "spend"
                        ? "bg-[var(--accent)] text-white"
                        : "text-[var(--muted)] hover:text-[var(--ink)]"
                    }`}
                  >
                    ซื้อสูงสุด
                  </button>
                  <button
                    type="button"
                    onClick={() => setTopTab("usage")}
                    className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                      topTab === "usage"
                        ? "bg-[var(--alert)] text-white"
                        : "text-[var(--muted)] hover:text-[var(--ink)]"
                    }`}
                  >
                    ใช้จริงสูงสุด
                  </button>
                </div>
              </div>

              {topTab === "spend" ? (
                monthly.top_items.length === 0 ? (
                  <p className="py-3 text-center text-xs text-[var(--muted)]">
                    ไม่มีรายการซื้อแบบระบุราคาในเดือนนี้
                  </p>
                ) : (
                  <ul className="divide-y divide-[var(--border)]">
                    {monthly.top_items.map((item) => (
                      <li key={item.item_id}>
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() => void loadItemStats(item.item_id, monthly.month)}
                          className="flex w-full items-center justify-between gap-2 py-2.5 text-left text-xs transition-colors hover:bg-[var(--bg)]/60 disabled:opacity-60"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-[var(--ink)]">
                              {item.item_name}
                            </p>
                            <p className="text-[11px] text-[var(--muted)] tabular-nums">
                              {formatQuantity(item.total_qty)} {item.base_unit} ·{" "}
                              {item.purchase_count} ครั้ง
                              {item.avg_unit_price !== null
                                ? ` · เฉลี่ย ${formatBaht(item.avg_unit_price)}/${item.base_unit}`
                                : ""}
                            </p>
                          </div>
                          <span className="flex shrink-0 items-center gap-1.5 font-semibold tabular-nums text-[var(--ink)]">
                            {formatBaht(item.total_spend)}
                            <span aria-hidden="true" className="text-[var(--muted)]">
                              ›
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )
              ) : monthly.top_usage_items.length === 0 ? (
                <p className="py-3 text-center text-xs text-[var(--muted)]">
                  ไม่มีรายการหยิบใช้ที่ประเมินราคาได้ในเดือนนี้
                </p>
              ) : (
                <ul className="divide-y divide-[var(--border)]">
                  {monthly.top_usage_items.map((item) => (
                    <li key={item.item_id}>
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => void loadItemStats(item.item_id, monthly.month)}
                        className="flex w-full items-center justify-between gap-2 py-2.5 text-left text-xs transition-colors hover:bg-[var(--bg)]/60 disabled:opacity-60"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium text-[var(--ink)]">
                            {item.item_name}
                          </p>
                          <p className="text-[11px] text-[var(--muted)] tabular-nums">
                            ใช้ {formatQuantity(item.total_qty_out)} {item.base_unit} ·{" "}
                            {item.out_tx_count} ครั้ง
                            {item.reference_unit_price !== null
                              ? ` · อ้างอิง ${formatBaht(item.reference_unit_price)}/${item.base_unit}`
                              : ""}
                          </p>
                        </div>
                        <span className="flex shrink-0 items-center gap-1.5 font-semibold tabular-nums text-[var(--ink)]">
                          ~{formatBaht(item.usage_cost)}
                          <span aria-hidden="true" className="text-[var(--muted)]">
                            ›
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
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
                  <li key={row.item_id}>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void loadItemStats(row.item_id, monthly.month)}
                      className="flex w-full items-center justify-between gap-2 py-2.5 text-left text-xs transition-colors hover:bg-[var(--bg)]/60 disabled:opacity-60"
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
                      <span className="flex shrink-0 items-center gap-1.5">
                        <span
                          className={`rounded-md px-2 py-1 text-[11px] font-semibold tabular-nums ${
                            row.estimated_days_remaining <= 7
                              ? "bg-[var(--alert-soft)] text-[var(--alert)]"
                              : "bg-[var(--bg)] text-[var(--ink)]"
                          }`}
                        >
                          ~{row.estimated_days_remaining} วัน
                        </span>
                        <span aria-hidden="true" className="text-[var(--muted)]">
                          ›
                        </span>
                      </span>
                    </button>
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
                  <li key={row.item_id}>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void loadItemStats(row.item_id, monthly.month)}
                      className="flex w-full items-center justify-between gap-2 py-2.5 text-left text-xs transition-colors hover:bg-[var(--bg)]/60 disabled:opacity-60"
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
                      <span className="flex shrink-0 items-center gap-1.5">
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                            row.delta > 0
                              ? "bg-[var(--alert-soft)] text-[var(--alert)]"
                              : "bg-[var(--accent)]/10 text-[var(--accent)]"
                          }`}
                        >
                          {formatMomPercent(row.delta_percent)}
                        </span>
                        <span aria-hidden="true" className="text-[var(--muted)]">
                          ›
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}
