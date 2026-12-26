"use client";

import { formatBaht, formatQuantity, formatShortDate } from "@/lib/stock-format";
import { formatMomPercent, formatThaiMonth } from "@/lib/stats-format";
import type { ItemStatsResponse } from "@/lib/stats-types";
import { SpendingTrendChart } from "./SpendingTrendChart";

interface ItemStatsViewProps {
  stats: ItemStatsResponse;
  onBack: () => void;
  onSelectMonth: (month: string) => void;
}

export function ItemStatsView({
  stats,
  onBack,
  onSelectMonth,
}: ItemStatsViewProps) {
  const { item, month_summary: summary, averages, burn_rate: burnRate } = stats;
  const momLabel = formatMomPercent(summary.mom_percent);

  const unitPriceValue = summary.avg_unit_price ?? averages.overall_avg_unit_price;
  const unitPriceSublabel =
    summary.avg_unit_price !== null
      ? "เฉลี่ยเดือนนี้"
      : averages.overall_avg_unit_price !== null
        ? "เฉลี่ยทั้งหมด"
        : "ยังไม่มีข้อมูลราคา";

  const usageCostSublabel =
    summary.total_qty_out === 0
      ? "ยังไม่มีการหยิบใช้"
      : summary.reference_unit_price !== null
        ? `${formatQuantity(summary.total_qty_out)} ${item.base_unit} × ${formatBaht(
            summary.reference_unit_price
          )} (${summary.reference_price_source === "month_avg" ? "เฉลี่ยเดือนนี้" : "ราคาล่าสุด"})`
        : "ยังไม่ทราบราคาซื้อ";

  const burnSubParts: string[] = [];
  if (burnRate.estimated_monthly_cost !== null) {
    burnSubParts.push(`~${formatBaht(burnRate.estimated_monthly_cost)}/เดือน`);
  }
  if (burnRate.estimated_days_remaining !== null) {
    burnSubParts.push(`เหลือ ~${burnRate.estimated_days_remaining} วัน`);
  }
  const burnSublabel =
    burnSubParts.length > 0 ? burnSubParts.join(" · ") : "ยังไม่มีการตัดสต็อก";

  const showBrandComparison =
    stats.by_brand.some((row) => row.brand_name !== null) ||
    stats.by_brand.length > 1;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <h2 className="truncate text-base font-semibold text-[var(--ink)]">
              {item.name}
            </h2>
            {item.archived && (
              <span className="rounded bg-[var(--bg)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--muted)]">
                เก็บแล้ว
              </span>
            )}
          </div>
          <p className="text-[11px] text-[var(--muted)] tabular-nums">
            {item.category_name ? `${item.category_name} · ` : ""}
            คงเหลือ {formatQuantity(item.current_stock)} {item.base_unit}
          </p>
        </div>

        <button
          type="button"
          onClick={onBack}
          className="shrink-0 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
        >
          ← ภาพรวม
        </button>
      </div>

      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <p className="text-xs text-[var(--muted)]">
          ยอดซื้อ {item.name} เดือน {formatThaiMonth(summary.month)}
        </p>
        <div className="mt-1 flex flex-wrap items-baseline gap-2">
          <span className="text-3xl font-semibold tracking-tight tabular-nums text-[var(--ink)]">
            {formatBaht(summary.total_spend)}
          </span>
          {momLabel && (
            <span
              className={`rounded-md px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                summary.mom_delta > 0
                  ? "bg-[var(--alert-soft)] text-[var(--alert)]"
                  : "bg-[var(--accent)]/10 text-[var(--accent)]"
              }`}
            >
              {momLabel} เทียบเดือนก่อน
            </span>
          )}
        </div>

        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--muted)] tabular-nums">
          <span>ซื้อ {summary.known_tx_count} ครั้ง</span>
          <span>
            เติม {formatQuantity(summary.total_qty_in)} {item.base_unit}
          </span>
          {summary.free_tx_count > 0 && <span>ฟรี {summary.free_tx_count} ครั้ง</span>}
          <span>
            หยิบใช้ {formatQuantity(summary.total_qty_out)} {item.base_unit}
          </span>
        </div>

        {summary.excluded_na_count > 0 && (
          <p className="mt-3 rounded-lg bg-[var(--bg)] px-3 py-2 text-xs text-[var(--muted)]">
            ไม่รวม <strong>{summary.excluded_na_count} รายการ</strong> ที่ระบุราคาเป็น N/A
          </p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5">
          <p className="text-[11px] text-[var(--muted)]">เฉลี่ยต่อเดือน</p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-[var(--ink)]">
            {formatBaht(averages.monthly_spend_avg)}
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--muted)] tabular-nums">
            จาก {averages.tracked_months} เดือนล่าสุด
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5">
          <p className="text-[11px] text-[var(--muted)]">มูลค่าที่หยิบใช้เดือนนี้</p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-[var(--ink)]">
            {summary.estimated_usage_cost !== null
              ? formatBaht(summary.estimated_usage_cost)
              : "N/A"}
          </p>
          <p className="mt-0.5 text-[11px] leading-snug text-[var(--muted)] tabular-nums">
            {usageCostSublabel}
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5">
          <p className="text-[11px] text-[var(--muted)]">
            ราคาเฉลี่ย / {item.base_unit}
          </p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-[var(--ink)]">
            {unitPriceValue !== null ? formatBaht(unitPriceValue) : "N/A"}
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--muted)]">
            {unitPriceSublabel}
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5">
          <p className="text-[11px] text-[var(--muted)]">
            อัตราการใช้ ({burnRate.window_days} วัน)
          </p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-[var(--ink)]">
            {burnRate.daily_burn_rate > 0
              ? `${burnRate.daily_burn_rate.toFixed(2)} ${item.base_unit}/วัน`
              : "—"}
          </p>
          <p className="mt-0.5 text-[11px] leading-snug text-[var(--muted)] tabular-nums">
            {burnSublabel}
          </p>
        </div>
      </div>

      <SpendingTrendChart
        points={stats.trends}
        selectedMonth={summary.month}
        onSelectMonth={onSelectMonth}
        title={`ยอดซื้อ vs ยอดใช้ ${item.name} (6 เดือน)`}
      />

      {showBrandComparison && (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="mb-3 flex items-baseline justify-between gap-2">
            <h3 className="text-sm font-semibold text-[var(--ink)]">
              เปรียบเทียบยี่ห้อ / ชนิด
            </h3>
            <span className="text-[11px] text-[var(--muted)]">
              เรียงจากเฉลี่ยถูกสุด
            </span>
          </div>

          <ul className="divide-y divide-[var(--border)]">
            {stats.by_brand.map((row) => {
              const key = `${row.brand_id ?? "none"}-${row.variant_id ?? "none"}`;
              const label = row.brand_name
                ? `${row.brand_name}${row.variant_name ? ` · ${row.variant_name}` : ""}`
                : "ไม่ระบุยี่ห้อ";
              return (
                <li
                  key={key}
                  className="flex items-center justify-between gap-2 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-[var(--ink)]">{label}</p>
                    <p className="text-[11px] text-[var(--muted)] tabular-nums">
                      ซื้อ {row.purchase_count} ครั้ง · {formatQuantity(row.total_qty)}{" "}
                      {item.base_unit}
                      {row.latest_unit_price !== null
                        ? ` · ล่าสุด ${formatBaht(row.latest_unit_price)}`
                        : ""}
                    </p>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <p className="font-semibold text-[var(--ink)]">
                      {row.avg_unit_price !== null
                        ? formatBaht(row.avg_unit_price)
                        : "N/A"}
                    </p>
                    <p className="text-[10px] text-[var(--muted)]">
                      / {item.base_unit}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <h3 className="mb-3 text-sm font-semibold text-[var(--ink)]">
          ประวัติการซื้อล่าสุด (ระบุราคา)
        </h3>

        {stats.recent_purchases.length === 0 ? (
          <p className="py-3 text-center text-xs text-[var(--muted)]">
            ยังไม่มีประวัติการซื้อแบบระบุราคาสำหรับรายการนี้
          </p>
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {stats.recent_purchases.map((tx) => {
              const deltaLabel = formatMomPercent(tx.delta_percent);
              const metaParts: string[] = [formatShortDate(tx.occurred_at)];
              if (tx.brand_name) {
                metaParts.push(
                  tx.variant_name ? `${tx.brand_name} · ${tx.variant_name}` : tx.brand_name
                );
              }
              return (
                <li
                  key={tx.id}
                  className="flex items-start justify-between gap-2 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-[var(--ink)] tabular-nums">
                      {formatQuantity(tx.input_qty)} {tx.input_unit}
                      <span className="ml-1.5 font-normal text-[var(--muted)]">
                        ({metaParts.join(" · ")})
                      </span>
                    </p>
                    <p className="mt-0.5 text-[11px] text-[var(--muted)] tabular-nums">
                      {tx.unit_price !== null
                        ? `${formatBaht(tx.unit_price)} / ${item.base_unit}`
                        : "ไม่ระบุราคาต่อหน่วย"}
                      {tx.note ? ` · ${tx.note}` : ""}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-0.5 tabular-nums">
                    <span className="font-semibold text-[var(--ink)]">
                      {tx.total_price !== null ? formatBaht(tx.total_price) : "N/A"}
                    </span>
                    {deltaLabel && tx.delta_percent !== 0 && (
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          (tx.delta_percent ?? 0) > 0
                            ? "bg-[var(--alert-soft)] text-[var(--alert)]"
                            : "bg-[var(--accent)]/10 text-[var(--accent)]"
                        }`}
                      >
                        {deltaLabel}
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
