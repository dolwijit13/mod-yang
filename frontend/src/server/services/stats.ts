import { and, desc, eq, gte, gt, inArray, isNotNull, isNull, lt, lte, min, sql } from "drizzle-orm";
import type {
  CategorySpendRow,
  InsightsResponse,
  ItemBrandComparisonRow,
  ItemPurchaseHistoryRow,
  ItemStatsResponse,
  ItemTrendMonthPoint,
  MonthlySummaryResponse,
  PriceChangeRow,
  RunoutPrediction,
  SpendingTrendsResponse,
  TopItemRow,
  TopUsageItemRow,
  TrendMonthPoint,
} from "@/lib/stats-types";
import { getDb, type Db } from "../db/client";
import {
  categories,
  itemBrands,
  items,
  itemVariants,
  stockTransactions,
  type ItemRow,
  type StockTransactionRow,
  type UserRow,
} from "../db/schema";
import { NotFoundError } from "../errors";
import { roundTo, toNullableNumber, toNumber } from "../numbers";
import { computeStockStatus } from "../serializers";
import {
  formatLocalYearMonth,
  localMidnightToUtc,
  parseYearMonth,
  resolveTimezone,
  shiftYearMonth,
  toIso8601,
} from "../time";

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const WINDOW_DAYS = 90;
const RECENT_PURCHASE_LIMIT = 10;

interface KnownInLite {
  item_id: number;
  occurred_at: Date;
  total_price: string | null;
  base_qty_delta: string;
  unit_price: string | null;
}

interface OutTxLite {
  item_id: number;
  base_qty_delta: string;
}

interface UsageEstimate {
  total_usage_cost: number;
  priced_out_tx_count: number;
  unpriced_out_tx_count: number;
  by_item: Map<
    number,
    {
      usage_cost: number | null;
      qty_out: number;
      out_tx_count: number;
      reference_unit_price: number | null;
    }
  >;
}

class UsageCostCalculator {
  private readonly knownInByItem: Map<number, KnownInLite[]>;

  constructor(rows: KnownInLite[]) {
    this.knownInByItem = new Map();
    for (const row of rows) {
      const list = this.knownInByItem.get(row.item_id) ?? [];
      list.push(row);
      this.knownInByItem.set(row.item_id, list);
    }
  }

  static async create(db: Db, userId: number, itemIds: number[]): Promise<UsageCostCalculator> {
    const uniqueIds = [...new Set(itemIds)];
    if (uniqueIds.length === 0) {
      return new UsageCostCalculator([]);
    }

    const rows = await db
      .select({
        item_id: stockTransactions.item_id,
        occurred_at: stockTransactions.occurred_at,
        total_price: stockTransactions.total_price,
        base_qty_delta: stockTransactions.base_qty_delta,
        unit_price: stockTransactions.unit_price,
      })
      .from(stockTransactions)
      .where(
        and(
          eq(stockTransactions.user_id, userId),
          isNull(stockTransactions.undone_at),
          eq(stockTransactions.tx_type, "in"),
          eq(stockTransactions.price_status, "known"),
          isNotNull(stockTransactions.total_price),
          inArray(stockTransactions.item_id, uniqueIds)
        )
      )
      .orderBy(desc(stockTransactions.occurred_at), desc(stockTransactions.id));

    return new UsageCostCalculator(rows);
  }

  referenceUnitPrice(itemId: number, monthStartUtc: Date, monthEndUtc: Date): number | null {
    const txs = this.knownInByItem.get(itemId);
    if (!txs || txs.length === 0) return null;

    const monthTxs = txs.filter(
      (tx) =>
        tx.occurred_at.getTime() >= monthStartUtc.getTime() &&
        tx.occurred_at.getTime() < monthEndUtc.getTime()
    );
    if (monthTxs.length > 0) {
      const monthQty = monthTxs.reduce((sum, tx) => sum + toNumber(tx.base_qty_delta), 0);
      const monthSpend = monthTxs.reduce((sum, tx) => sum + toNumber(tx.total_price), 0);
      if (monthQty > 0) {
        return roundTo(monthSpend / monthQty, 4);
      }
    }

    const priorTx =
      txs.find(
        (tx) => tx.unit_price !== null && tx.occurred_at.getTime() < monthEndUtc.getTime()
      ) ?? txs.find((tx) => tx.unit_price !== null);

    if (!priorTx || priorTx.unit_price === null) return null;
    return roundTo(toNumber(priorTx.unit_price), 4);
  }

  estimateForMonth(outTxs: OutTxLite[], monthStartUtc: Date, monthEndUtc: Date): UsageEstimate {
    let totalUsageCost = 0;
    let pricedOutTxCount = 0;
    let unpricedOutTxCount = 0;
    const byItem = new Map<
      number,
      {
        usage_cost: number | null;
        qty_out: number;
        out_tx_count: number;
        reference_unit_price: number | null;
      }
    >();

    const grouped = new Map<number, OutTxLite[]>();
    for (const tx of outTxs) {
      const list = grouped.get(tx.item_id) ?? [];
      list.push(tx);
      grouped.set(tx.item_id, list);
    }

    for (const [itemId, txs] of grouped.entries()) {
      const qtyOut = txs.reduce((sum, tx) => sum + Math.abs(toNumber(tx.base_qty_delta)), 0);
      const refPrice = this.referenceUnitPrice(itemId, monthStartUtc, monthEndUtc);

      let usageCost: number | null;
      if (refPrice !== null) {
        usageCost = roundTo(qtyOut * refPrice, 2);
        totalUsageCost += usageCost;
        pricedOutTxCount += txs.length;
      } else {
        usageCost = null;
        unpricedOutTxCount += txs.length;
      }

      byItem.set(itemId, {
        usage_cost: usageCost,
        qty_out: roundTo(qtyOut, 2),
        out_tx_count: txs.length,
        reference_unit_price: refPrice !== null ? roundTo(refPrice, 2) : null,
      });
    }

    return {
      total_usage_cost: roundTo(totalUsageCost, 2),
      priced_out_tx_count: pricedOutTxCount,
      unpriced_out_tx_count: unpricedOutTxCount,
      by_item: byItem,
    };
  }
}

function clampMonths(raw: unknown): number {
  const parsed = Number.parseInt(String(raw ?? ""), 10);
  if (!Number.isFinite(parsed)) return 6;
  return Math.max(1, Math.min(12, parsed));
}

export async function getMonthlySummary(
  user: Pick<UserRow, "id" | "timezone">,
  options: { month?: string | null; now?: Date; db?: Db } = {}
): Promise<MonthlySummaryResponse> {
  const db = options.db ?? getDb();
  const now = options.now ?? new Date();
  const tz = resolveTimezone(user.timezone);

  const currentYm = parseYearMonth(options.month, tz, now);
  const nextYm = shiftYearMonth(currentYm.year, currentYm.month, 1);
  const prevYm = shiftYearMonth(currentYm.year, currentYm.month, -1);

  const monthStartUtc = localMidnightToUtc(currentYm.year, currentYm.month, 1, tz);
  const monthEndUtc = localMidnightToUtc(nextYm.year, nextYm.month, 1, tz);
  const prevStartUtc = localMidnightToUtc(prevYm.year, prevYm.month, 1, tz);

  const [inRows, prevSpendRows, outRows, prevOutRows] = await Promise.all([
    db
      .select({
        tx: stockTransactions,
        item: items,
        categoryId: categories.id,
        categoryName: categories.name,
      })
      .from(stockTransactions)
      .innerJoin(items, eq(stockTransactions.item_id, items.id))
      .leftJoin(categories, eq(items.category_id, categories.id))
      .where(
        and(
          eq(stockTransactions.user_id, user.id),
          isNull(stockTransactions.undone_at),
          eq(stockTransactions.tx_type, "in"),
          gte(stockTransactions.occurred_at, monthStartUtc),
          lt(stockTransactions.occurred_at, monthEndUtc)
        )
      ),
    db
      .select({
        total: sql<string>`COALESCE(SUM(${stockTransactions.total_price}), 0)`,
      })
      .from(stockTransactions)
      .where(
        and(
          eq(stockTransactions.user_id, user.id),
          isNull(stockTransactions.undone_at),
          eq(stockTransactions.tx_type, "in"),
          eq(stockTransactions.price_status, "known"),
          gte(stockTransactions.occurred_at, prevStartUtc),
          lt(stockTransactions.occurred_at, monthStartUtc)
        )
      ),
    db
      .select({
        tx: stockTransactions,
        item: items,
        categoryId: categories.id,
        categoryName: categories.name,
      })
      .from(stockTransactions)
      .innerJoin(items, eq(stockTransactions.item_id, items.id))
      .leftJoin(categories, eq(items.category_id, categories.id))
      .where(
        and(
          eq(stockTransactions.user_id, user.id),
          isNull(stockTransactions.undone_at),
          eq(stockTransactions.tx_type, "out"),
          gte(stockTransactions.occurred_at, monthStartUtc),
          lt(stockTransactions.occurred_at, monthEndUtc)
        )
      ),
    db
      .select({
        item_id: stockTransactions.item_id,
        base_qty_delta: stockTransactions.base_qty_delta,
      })
      .from(stockTransactions)
      .where(
        and(
          eq(stockTransactions.user_id, user.id),
          isNull(stockTransactions.undone_at),
          eq(stockTransactions.tx_type, "out"),
          gte(stockTransactions.occurred_at, prevStartUtc),
          lt(stockTransactions.occurred_at, monthStartUtc)
        )
      ),
  ]);

  const knownRows = inRows.filter(
    (r) => r.tx.price_status === "known" && r.tx.total_price !== null
  );
  const freeTxCount = inRows.filter((r) => r.tx.price_status === "free").length;
  const excludedNaCount = inRows.filter((r) => r.tx.price_status === "unknown").length;
  const totalSpend = roundTo(
    knownRows.reduce((sum, r) => sum + toNumber(r.tx.total_price), 0),
    2
  );
  const previousMonthSpend = roundTo(toNumber(prevSpendRows[0]?.total), 2);
  const momDelta = roundTo(totalSpend - previousMonthSpend, 2);
  const momPercent =
    previousMonthSpend > 0 ? roundTo((momDelta / previousMonthSpend) * 100, 1) : null;

  const usageItemIds = [
    ...outRows.map((r) => r.tx.item_id),
    ...prevOutRows.map((r) => r.item_id),
  ];
  const calculator = await UsageCostCalculator.create(db, user.id, usageItemIds);

  const currentUsage = calculator.estimateForMonth(
    outRows.map((r) => ({ item_id: r.tx.item_id, base_qty_delta: r.tx.base_qty_delta })),
    monthStartUtc,
    monthEndUtc
  );
  const prevUsage = calculator.estimateForMonth(prevOutRows, prevStartUtc, monthStartUtc);

  const totalUsageCost = currentUsage.total_usage_cost;
  const previousMonthUsageCost = prevUsage.total_usage_cost;
  const usageMomDelta = roundTo(totalUsageCost - previousMonthUsageCost, 2);
  const usageMomPercent =
    previousMonthUsageCost > 0
      ? roundTo((usageMomDelta / previousMonthUsageCost) * 100, 1)
      : null;

  // Build category breakdown
  const catMap = new Map<
    string,
    {
      category_id: number | null;
      category_name: string;
      amount: number;
      tx_count: number;
      usage_amount: number;
      out_tx_count: number;
    }
  >();

  const getCatBucket = (categoryId: number | null, categoryName: string | null) => {
    const key = categoryId === null ? "null" : String(categoryId);
    let bucket = catMap.get(key);
    if (!bucket) {
      bucket = {
        category_id: categoryId,
        category_name: categoryName ?? "ไม่ระบุหมวด",
        amount: 0,
        tx_count: 0,
        usage_amount: 0,
        out_tx_count: 0,
      };
      catMap.set(key, bucket);
    }
    return bucket;
  };

  for (const r of knownRows) {
    const bucket = getCatBucket(r.categoryId ?? null, r.categoryName ?? null);
    bucket.amount += toNumber(r.tx.total_price);
    bucket.tx_count += 1;
  }

  const outByItemMeta = new Map<
    number,
    { item: ItemRow; categoryId: number | null; categoryName: string | null; count: number }
  >();
  for (const r of outRows) {
    const existing = outByItemMeta.get(r.item.id);
    if (existing) {
      existing.count += 1;
    } else {
      outByItemMeta.set(r.item.id, {
        item: r.item,
        categoryId: r.categoryId ?? null,
        categoryName: r.categoryName ?? null,
        count: 1,
      });
    }
  }

  for (const [itemId, meta] of outByItemMeta.entries()) {
    const itemUsage = currentUsage.by_item.get(itemId);
    if (!itemUsage || itemUsage.usage_cost === null) continue;
    const bucket = getCatBucket(meta.categoryId, meta.categoryName);
    bucket.usage_amount += itemUsage.usage_cost;
    bucket.out_tx_count += meta.count;
  }

  const byCategory: CategorySpendRow[] = [...catMap.values()]
    .map((b) => {
      const amount = roundTo(b.amount, 2);
      const usageAmount = roundTo(b.usage_amount, 2);
      return {
        category_id: b.category_id,
        category_name: b.category_name,
        amount,
        percent: totalSpend > 0 ? roundTo((amount / totalSpend) * 100, 1) : 0.0,
        tx_count: b.tx_count,
        usage_amount: usageAmount,
        usage_percent:
          totalUsageCost > 0 ? roundTo((usageAmount / totalUsageCost) * 100, 1) : 0.0,
        out_tx_count: b.out_tx_count,
      };
    })
    .sort((a, b) => {
      if (b.amount !== a.amount) return b.amount - a.amount;
      if (b.usage_amount !== a.usage_amount) return b.usage_amount - a.usage_amount;
      return a.category_name.localeCompare(b.category_name);
    });

  // Top spend items
  const spendItemMap = new Map<
    number,
    { item: ItemRow; totalSpend: number; totalQty: number; purchaseCount: number }
  >();
  for (const r of knownRows) {
    const entry = spendItemMap.get(r.item.id) ?? {
      item: r.item,
      totalSpend: 0,
      totalQty: 0,
      purchaseCount: 0,
    };
    entry.totalSpend += toNumber(r.tx.total_price);
    entry.totalQty += toNumber(r.tx.base_qty_delta);
    entry.purchaseCount += 1;
    spendItemMap.set(r.item.id, entry);
  }

  const topItems: TopItemRow[] = [...spendItemMap.values()]
    .map((entry) => {
      const spend = roundTo(entry.totalSpend, 2);
      const qty = roundTo(entry.totalQty, 2);
      return {
        item_id: entry.item.id,
        item_name: entry.item.name,
        base_unit: entry.item.base_unit,
        total_spend: spend,
        total_qty: qty,
        avg_unit_price: qty > 0 ? roundTo(spend / qty, 2) : null,
        purchase_count: entry.purchaseCount,
      };
    })
    .sort((a, b) => {
      if (b.total_spend !== a.total_spend) return b.total_spend - a.total_spend;
      return a.item_name.localeCompare(b.item_name);
    })
    .slice(0, 5);

  // Top usage items
  const topUsageItems: TopUsageItemRow[] = [];
  for (const [itemId, stats] of currentUsage.by_item.entries()) {
    if (stats.usage_cost === null || stats.usage_cost <= 0) continue;
    const meta = outByItemMeta.get(itemId);
    if (!meta) continue;
    topUsageItems.push({
      item_id: meta.item.id,
      item_name: meta.item.name,
      base_unit: meta.item.base_unit,
      usage_cost: stats.usage_cost,
      total_qty_out: stats.qty_out,
      out_tx_count: stats.out_tx_count,
      reference_unit_price: stats.reference_unit_price,
    });
  }
  topUsageItems.sort((a, b) => {
    if (b.usage_cost !== a.usage_cost) return b.usage_cost - a.usage_cost;
    return a.item_name.localeCompare(b.item_name);
  });

  return {
    month: currentYm.key,
    timezone: tz,
    total_spend: totalSpend,
    known_tx_count: knownRows.length,
    free_tx_count: freeTxCount,
    excluded_na_count: excludedNaCount,
    previous_month_spend: previousMonthSpend,
    mom_delta: momDelta,
    mom_percent: momPercent,
    out_tx_count: outRows.length,
    total_usage_cost: totalUsageCost,
    previous_month_usage_cost: previousMonthUsageCost,
    usage_mom_delta: usageMomDelta,
    usage_mom_percent: usageMomPercent,
    unpriced_out_tx_count: currentUsage.unpriced_out_tx_count,
    by_category: byCategory,
    top_items: topItems,
    top_usage_items: topUsageItems.slice(0, 5),
  };
}

export async function getSpendingTrends(
  user: Pick<UserRow, "id" | "timezone">,
  options: { months?: unknown; now?: Date; db?: Db } = {}
): Promise<SpendingTrendsResponse> {
  const db = options.db ?? getDb();
  const now = options.now ?? new Date();
  const tz = resolveTimezone(user.timezone);
  const monthsCount = clampMonths(options.months);

  const currentYm = parseYearMonth(null, tz, now);
  const earliestYm = shiftYearMonth(currentYm.year, currentYm.month, -(monthsCount - 1));
  const nextYm = shiftYearMonth(currentYm.year, currentYm.month, 1);

  const earliestUtc = localMidnightToUtc(earliestYm.year, earliestYm.month, 1, tz);
  const nextUtc = localMidnightToUtc(nextYm.year, nextYm.month, 1, tz);

  const rows = await db
    .select({
      item_id: stockTransactions.item_id,
      tx_type: stockTransactions.tx_type,
      occurred_at: stockTransactions.occurred_at,
      price_status: stockTransactions.price_status,
      total_price: stockTransactions.total_price,
      base_qty_delta: stockTransactions.base_qty_delta,
    })
    .from(stockTransactions)
    .where(
      and(
        eq(stockTransactions.user_id, user.id),
        isNull(stockTransactions.undone_at),
        inArray(stockTransactions.tx_type, ["in", "out"]),
        gte(stockTransactions.occurred_at, earliestUtc),
        lt(stockTransactions.occurred_at, nextUtc)
      )
    );

  const inBuckets = new Map<
    string,
    { total_spend: number; excluded_na_count: number; purchase_count: number }
  >();
  const outByMonth = new Map<string, OutTxLite[]>();
  const outItemIds: number[] = [];

  for (const tx of rows) {
    const key = formatLocalYearMonth(tx.occurred_at, tz);
    if (tx.tx_type === "in") {
      const bucket = inBuckets.get(key) ?? {
        total_spend: 0,
        excluded_na_count: 0,
        purchase_count: 0,
      };
      bucket.purchase_count += 1;
      if (tx.price_status === "known" && tx.total_price !== null) {
        bucket.total_spend += toNumber(tx.total_price);
      } else if (tx.price_status === "unknown") {
        bucket.excluded_na_count += 1;
      }
      inBuckets.set(key, bucket);
    } else {
      const list = outByMonth.get(key) ?? [];
      list.push({ item_id: tx.item_id, base_qty_delta: tx.base_qty_delta });
      outByMonth.set(key, list);
      outItemIds.push(tx.item_id);
    }
  }

  const calculator = await UsageCostCalculator.create(db, user.id, outItemIds);

  const series: TrendMonthPoint[] = [];
  for (let offset = 0; offset < monthsCount; offset += 1) {
    const ym = shiftYearMonth(earliestYm.year, earliestYm.month, offset);
    const ymNext = shiftYearMonth(ym.year, ym.month, 1);
    const startUtc = localMidnightToUtc(ym.year, ym.month, 1, tz);
    const endUtc = localMidnightToUtc(ymNext.year, ymNext.month, 1, tz);

    const bucket = inBuckets.get(ym.key) ?? {
      total_spend: 0,
      excluded_na_count: 0,
      purchase_count: 0,
    };
    const monthOut = outByMonth.get(ym.key) ?? [];
    const usage = calculator.estimateForMonth(monthOut, startUtc, endUtc);

    series.push({
      month: ym.key,
      total_spend: roundTo(bucket.total_spend, 2),
      excluded_na_count: bucket.excluded_na_count,
      purchase_count: bucket.purchase_count,
      estimated_usage_cost: usage.total_usage_cost,
      out_tx_count: monthOut.length,
      unpriced_out_tx_count: usage.unpriced_out_tx_count,
    });
  }

  return {
    timezone: tz,
    months: series,
  };
}

export async function getActionableInsights(
  user: Pick<UserRow, "id" | "timezone">,
  options: { now?: Date; db?: Db } = {}
): Promise<InsightsResponse> {
  const db = options.db ?? getDb();
  const now = options.now ?? new Date();
  const windowStart = new Date(now.getTime() - WINDOW_DAYS * MS_PER_DAY);

  const [activeItems, knownPriceRows, spend90dRows] = await Promise.all([
    db
      .select()
      .from(items)
      .where(and(eq(items.user_id, user.id), isNull(items.archived_at), gt(items.current_stock, "0"))),
    db
      .select({
        tx: stockTransactions,
        item: items,
        brandName: itemBrands.name,
        variantName: itemVariants.name,
      })
      .from(stockTransactions)
      .innerJoin(items, eq(stockTransactions.item_id, items.id))
      .leftJoin(itemBrands, eq(stockTransactions.item_brand_id, itemBrands.id))
      .leftJoin(itemVariants, eq(stockTransactions.item_variant_id, itemVariants.id))
      .where(
        and(
          eq(stockTransactions.user_id, user.id),
          isNull(stockTransactions.undone_at),
          eq(stockTransactions.tx_type, "in"),
          eq(stockTransactions.price_status, "known"),
          isNotNull(stockTransactions.unit_price)
        )
      )
      .orderBy(desc(stockTransactions.occurred_at), desc(stockTransactions.id)),
    db
      .select({
        tx: stockTransactions,
        item: items,
      })
      .from(stockTransactions)
      .innerJoin(items, eq(stockTransactions.item_id, items.id))
      .where(
        and(
          eq(stockTransactions.user_id, user.id),
          isNull(stockTransactions.undone_at),
          eq(stockTransactions.tx_type, "in"),
          eq(stockTransactions.price_status, "known"),
          isNotNull(stockTransactions.total_price),
          gte(stockTransactions.occurred_at, windowStart),
          lte(stockTransactions.occurred_at, now)
        )
      ),
  ]);

  // 1. Runout predictions
  const runoutPredictions: RunoutPrediction[] = [];
  if (activeItems.length > 0) {
    const consumedRows = await db
      .select({
        itemId: stockTransactions.item_id,
        consumed: sql<string>`COALESCE(SUM(ABS(${stockTransactions.base_qty_delta})), 0)`,
      })
      .from(stockTransactions)
      .where(
        and(
          eq(stockTransactions.user_id, user.id),
          isNull(stockTransactions.undone_at),
          eq(stockTransactions.tx_type, "out"),
          inArray(
            stockTransactions.item_id,
            activeItems.map((i) => i.id)
          ),
          gte(stockTransactions.occurred_at, windowStart),
          lte(stockTransactions.occurred_at, now)
        )
      )
      .groupBy(stockTransactions.item_id);

    const consumedByItem = new Map<number, number>();
    for (const row of consumedRows) {
      consumedByItem.set(row.itemId, toNumber(row.consumed));
    }

    for (const item of activeItems) {
      const consumed = consumedByItem.get(item.id) ?? 0;
      if (consumed <= 0) continue;

      const effectiveStartMs = Math.max(item.created_at.getTime(), windowStart.getTime());
      const windowDays = Math.max((now.getTime() - effectiveStartMs) / MS_PER_DAY, 1.0);
      const dailyBurnRate = roundTo(consumed / windowDays, 3);
      if (dailyBurnRate <= 0) continue;

      const currentStock = toNumber(item.current_stock);
      const estimatedDays = Math.floor(currentStock / dailyBurnRate);

      runoutPredictions.push({
        item_id: item.id,
        item_name: item.name,
        base_unit: item.base_unit,
        current_stock: currentStock,
        consumed_in_window: roundTo(consumed, 2),
        window_days: roundTo(windowDays, 1),
        daily_burn_rate: dailyBurnRate,
        estimated_days_remaining: estimatedDays,
      });
    }

    runoutPredictions.sort((a, b) => {
      if (a.estimated_days_remaining !== b.estimated_days_remaining) {
        return a.estimated_days_remaining - b.estimated_days_remaining;
      }
      return a.item_name.localeCompare(b.item_name);
    });
  }

  // 2. Price changes
  const priceGroups = new Map<
    number,
    Array<{
      tx: StockTransactionRow;
      item: ItemRow;
      brandName: string | null;
      variantName: string | null;
    }>
  >();
  for (const row of knownPriceRows) {
    const list = priceGroups.get(row.item.id) ?? [];
    list.push({
      tx: row.tx,
      item: row.item,
      brandName: row.brandName ?? null,
      variantName: row.variantName ?? null,
    });
    priceGroups.set(row.item.id, list);
  }

  const priceChanges: PriceChangeRow[] = [];
  for (const group of priceGroups.values()) {
    if (group.length < 2) continue;
    const latest = group[0];
    const previous = group[1];
    const latestPrice = toNumber(latest.tx.unit_price);
    const prevPrice = toNumber(previous.tx.unit_price);
    if (prevPrice <= 0) continue;

    const delta = roundTo(latestPrice - prevPrice, 4);
    const deltaPercent = roundTo((delta / prevPrice) * 100, 1);
    if (deltaPercent === 0) continue;

    priceChanges.push({
      item_id: latest.item.id,
      item_name: latest.item.name,
      base_unit: latest.item.base_unit,
      latest_unit_price: roundTo(latestPrice, 2),
      previous_unit_price: roundTo(prevPrice, 2),
      delta: roundTo(delta, 2),
      delta_percent: deltaPercent,
      latest_brand_name: latest.brandName,
      latest_variant_name: latest.variantName,
      latest_occurred_at: toIso8601(latest.tx.occurred_at),
      previous_occurred_at: toIso8601(previous.tx.occurred_at),
    });
  }
  priceChanges.sort((a, b) => Math.abs(b.delta_percent) - Math.abs(a.delta_percent));

  // 3. Top spending 90d
  const spendMap = new Map<
    number,
    { item: ItemRow; totalSpend: number; totalQty: number; count: number }
  >();
  for (const row of spend90dRows) {
    const entry = spendMap.get(row.item.id) ?? {
      item: row.item,
      totalSpend: 0,
      totalQty: 0,
      count: 0,
    };
    entry.totalSpend += toNumber(row.tx.total_price);
    entry.totalQty += toNumber(row.tx.base_qty_delta);
    entry.count += 1;
    spendMap.set(row.item.id, entry);
  }

  const topSpending90d: TopItemRow[] = [...spendMap.values()]
    .map((e) => {
      const totalSpend = roundTo(e.totalSpend, 2);
      const totalQty = roundTo(e.totalQty, 2);
      return {
        item_id: e.item.id,
        item_name: e.item.name,
        base_unit: e.item.base_unit,
        total_spend: totalSpend,
        total_qty: totalQty,
        avg_unit_price: totalQty > 0 ? roundTo(totalSpend / totalQty, 2) : null,
        purchase_count: e.count,
      };
    })
    .sort((a, b) => {
      if (b.total_spend !== a.total_spend) return b.total_spend - a.total_spend;
      return a.item_name.localeCompare(b.item_name);
    })
    .slice(0, 5);

  return {
    window_days: WINDOW_DAYS,
    runout_predictions: runoutPredictions.slice(0, 6),
    price_changes: priceChanges.slice(0, 8),
    top_spending_90d: topSpending90d,
  };
}

export async function getItemStats(
  user: Pick<UserRow, "id" | "timezone">,
  itemId: number,
  options: { month?: string | null; months?: unknown; now?: Date; db?: Db } = {}
): Promise<ItemStatsResponse> {
  const db = options.db ?? getDb();
  const now = options.now ?? new Date();
  const tz = resolveTimezone(user.timezone);
  const monthsCount = clampMonths(options.months);

  const [itemRow] = await db
    .select({
      item: items,
      categoryName: categories.name,
    })
    .from(items)
    .leftJoin(categories, eq(items.category_id, categories.id))
    .where(and(eq(items.id, itemId), eq(items.user_id, user.id)))
    .limit(1);

  if (!itemRow) throw new NotFoundError();
  const targetItem = itemRow.item;

  const selectedYm = parseYearMonth(options.month, tz, now);
  const selectedNextYm = shiftYearMonth(selectedYm.year, selectedYm.month, 1);
  const selectedPrevYm = shiftYearMonth(selectedYm.year, selectedYm.month, -1);

  const selectedStartUtc = localMidnightToUtc(selectedYm.year, selectedYm.month, 1, tz);
  const selectedEndUtc = localMidnightToUtc(selectedNextYm.year, selectedNextYm.month, 1, tz);
  const selectedPrevStartUtc = localMidnightToUtc(selectedPrevYm.year, selectedPrevYm.month, 1, tz);

  const currentYm = parseYearMonth(null, tz, now);
  const earliestTrendYm = shiftYearMonth(currentYm.year, currentYm.month, -(monthsCount - 1));
  const nextCurrentYm = shiftYearMonth(currentYm.year, currentYm.month, 1);
  const earliestTrendUtc = localMidnightToUtc(earliestTrendYm.year, earliestTrendYm.month, 1, tz);
  const nextCurrentUtc = localMidnightToUtc(nextCurrentYm.year, nextCurrentYm.month, 1, tz);

  const windowStart = new Date(now.getTime() - WINDOW_DAYS * MS_PER_DAY);

  const [
    allKnownInRows,
    trendTxs,
    monthInTxs,
    monthOutTxs,
    prevSpendRows,
    minTxRows,
    burnOutRows,
  ] = await Promise.all([
    db
      .select({
        tx: stockTransactions,
        brandName: itemBrands.name,
        variantName: itemVariants.name,
      })
      .from(stockTransactions)
      .leftJoin(itemBrands, eq(stockTransactions.item_brand_id, itemBrands.id))
      .leftJoin(itemVariants, eq(stockTransactions.item_variant_id, itemVariants.id))
      .where(
        and(
          eq(stockTransactions.user_id, user.id),
          eq(stockTransactions.item_id, itemId),
          isNull(stockTransactions.undone_at),
          eq(stockTransactions.tx_type, "in"),
          eq(stockTransactions.price_status, "known"),
          isNotNull(stockTransactions.total_price)
        )
      )
      .orderBy(desc(stockTransactions.occurred_at), desc(stockTransactions.id)),
    db
      .select({
        tx_type: stockTransactions.tx_type,
        occurred_at: stockTransactions.occurred_at,
        price_status: stockTransactions.price_status,
        total_price: stockTransactions.total_price,
        base_qty_delta: stockTransactions.base_qty_delta,
      })
      .from(stockTransactions)
      .where(
        and(
          eq(stockTransactions.user_id, user.id),
          eq(stockTransactions.item_id, itemId),
          isNull(stockTransactions.undone_at),
          inArray(stockTransactions.tx_type, ["in", "out"]),
          gte(stockTransactions.occurred_at, earliestTrendUtc),
          lt(stockTransactions.occurred_at, nextCurrentUtc)
        )
      ),
    db
      .select()
      .from(stockTransactions)
      .where(
        and(
          eq(stockTransactions.user_id, user.id),
          eq(stockTransactions.item_id, itemId),
          isNull(stockTransactions.undone_at),
          eq(stockTransactions.tx_type, "in"),
          gte(stockTransactions.occurred_at, selectedStartUtc),
          lt(stockTransactions.occurred_at, selectedEndUtc)
        )
      ),
    db
      .select()
      .from(stockTransactions)
      .where(
        and(
          eq(stockTransactions.user_id, user.id),
          eq(stockTransactions.item_id, itemId),
          isNull(stockTransactions.undone_at),
          eq(stockTransactions.tx_type, "out"),
          gte(stockTransactions.occurred_at, selectedStartUtc),
          lt(stockTransactions.occurred_at, selectedEndUtc)
        )
      ),
    db
      .select({
        total: sql<string>`COALESCE(SUM(${stockTransactions.total_price}), 0)`,
      })
      .from(stockTransactions)
      .where(
        and(
          eq(stockTransactions.user_id, user.id),
          eq(stockTransactions.item_id, itemId),
          isNull(stockTransactions.undone_at),
          eq(stockTransactions.tx_type, "in"),
          eq(stockTransactions.price_status, "known"),
          gte(stockTransactions.occurred_at, selectedPrevStartUtc),
          lt(stockTransactions.occurred_at, selectedStartUtc)
        )
      ),
    db
      .select({ minOccurred: min(stockTransactions.occurred_at) })
      .from(stockTransactions)
      .where(
        and(
          eq(stockTransactions.user_id, user.id),
          eq(stockTransactions.item_id, itemId),
          isNull(stockTransactions.undone_at)
        )
      ),
    db
      .select({
        consumed: sql<string>`COALESCE(SUM(ABS(${stockTransactions.base_qty_delta})), 0)`,
      })
      .from(stockTransactions)
      .where(
        and(
          eq(stockTransactions.user_id, user.id),
          eq(stockTransactions.item_id, itemId),
          isNull(stockTransactions.undone_at),
          eq(stockTransactions.tx_type, "out"),
          gte(stockTransactions.occurred_at, windowStart),
          lte(stockTransactions.occurred_at, now)
        )
      ),
  ]);

  const resolveReferencePrice = (
    avgUnitPrice: number | null,
    monthEndUtc: Date
  ): [number | null, "month_avg" | "latest_known" | null] => {
    if (avgUnitPrice !== null) {
      return [avgUnitPrice, "month_avg"];
    }
    const found =
      allKnownInRows.find(
        (r) => r.tx.unit_price !== null && r.tx.occurred_at.getTime() < monthEndUtc.getTime()
      ) ?? allKnownInRows.find((r) => r.tx.unit_price !== null);
    if (!found || found.tx.unit_price === null) {
      return [null, null];
    }
    return [roundTo(toNumber(found.tx.unit_price), 2), "latest_known"];
  };

  const computeEstimatedUsageCost = (
    totalQtyOut: number,
    refPrice: number | null
  ): number | null => {
    if (totalQtyOut === 0) return 0.0;
    if (refPrice === null) return null;
    return roundTo(totalQtyOut * refPrice, 2);
  };

  // Build trends
  const trendBuckets = new Map<
    string,
    {
      total_spend: number;
      known_qty_in: number;
      total_qty_in: number;
      total_qty_out: number;
      excluded_na_count: number;
      purchase_count: number;
    }
  >();

  for (const tx of trendTxs) {
    const key = formatLocalYearMonth(tx.occurred_at, tz);
    const bucket = trendBuckets.get(key) ?? {
      total_spend: 0,
      known_qty_in: 0,
      total_qty_in: 0,
      total_qty_out: 0,
      excluded_na_count: 0,
      purchase_count: 0,
    };
    if (tx.tx_type === "in") {
      bucket.purchase_count += 1;
      bucket.total_qty_in += toNumber(tx.base_qty_delta);
      if (tx.price_status === "known" && tx.total_price !== null) {
        bucket.total_spend += toNumber(tx.total_price);
        bucket.known_qty_in += toNumber(tx.base_qty_delta);
      } else if (tx.price_status === "unknown") {
        bucket.excluded_na_count += 1;
      }
    } else {
      bucket.total_qty_out += Math.abs(toNumber(tx.base_qty_delta));
    }
    trendBuckets.set(key, bucket);
  }

  const trendSeries: ItemTrendMonthPoint[] = [];
  for (let offset = 0; offset < monthsCount; offset += 1) {
    const ym = shiftYearMonth(earliestTrendYm.year, earliestTrendYm.month, offset);
    const ymNext = shiftYearMonth(ym.year, ym.month, 1);
    const bucket = trendBuckets.get(ym.key) ?? {
      total_spend: 0,
      known_qty_in: 0,
      total_qty_in: 0,
      total_qty_out: 0,
      excluded_na_count: 0,
      purchase_count: 0,
    };
    const totalSpend = roundTo(bucket.total_spend, 2);
    const knownQtyIn = roundTo(bucket.known_qty_in, 2);
    const totalQtyOut = roundTo(bucket.total_qty_out, 2);
    const avgUnitPrice = knownQtyIn > 0 ? roundTo(totalSpend / knownQtyIn, 2) : null;
    const [refPrice] = resolveReferencePrice(
      avgUnitPrice,
      localMidnightToUtc(ymNext.year, ymNext.month, 1, tz)
    );

    trendSeries.push({
      month: ym.key,
      total_spend: totalSpend,
      total_qty_in: roundTo(bucket.total_qty_in, 2),
      total_qty_out: totalQtyOut,
      avg_unit_price: avgUnitPrice,
      estimated_usage_cost: computeEstimatedUsageCost(totalQtyOut, refPrice),
      excluded_na_count: bucket.excluded_na_count,
      purchase_count: bucket.purchase_count,
    });
  }

  // Month summary
  const knownMonthIn = monthInTxs.filter(
    (tx) => tx.price_status === "known" && tx.total_price !== null
  );
  const freeTxCount = monthInTxs.filter((tx) => tx.price_status === "free").length;
  const excludedNaCount = monthInTxs.filter((tx) => tx.price_status === "unknown").length;

  const totalSpend = roundTo(
    knownMonthIn.reduce((sum, tx) => sum + toNumber(tx.total_price), 0),
    2
  );
  const knownQtyIn = roundTo(
    knownMonthIn.reduce((sum, tx) => sum + toNumber(tx.base_qty_delta), 0),
    2
  );
  const totalQtyIn = roundTo(
    monthInTxs.reduce((sum, tx) => sum + toNumber(tx.base_qty_delta), 0),
    2
  );
  const avgUnitPrice = knownQtyIn > 0 ? roundTo(totalSpend / knownQtyIn, 2) : null;
  const avgPerPurchase =
    knownMonthIn.length > 0 ? roundTo(totalSpend / knownMonthIn.length, 2) : null;

  const previousMonthSpend = roundTo(toNumber(prevSpendRows[0]?.total), 2);
  const momDelta = roundTo(totalSpend - previousMonthSpend, 2);
  const momPercent =
    previousMonthSpend > 0 ? roundTo((momDelta / previousMonthSpend) * 100, 1) : null;

  const totalQtyOut = roundTo(
    monthOutTxs.reduce((sum, tx) => sum + Math.abs(toNumber(tx.base_qty_delta)), 0),
    2
  );
  const [referenceUnitPrice, referencePriceSource] = resolveReferencePrice(
    avgUnitPrice,
    selectedEndUtc
  );
  const estimatedUsageCost = computeEstimatedUsageCost(totalQtyOut, referenceUnitPrice);

  // Averages
  const earliestTxTime = minTxRows[0]?.minOccurred ?? null;
  const anchorTime =
    earliestTxTime && earliestTxTime.getTime() < targetItem.created_at.getTime()
      ? earliestTxTime
      : targetItem.created_at;
  const anchorYmStr = formatLocalYearMonth(anchorTime, tz);
  const [anchorYear, anchorMonth] = anchorYmStr.split("-").map(Number);

  const anchorIndex = anchorYear * 12 + (anchorMonth - 1);
  const earliestIndex = earliestTrendYm.year * 12 + (earliestTrendYm.month - 1);
  const currentIndex = currentYm.year * 12 + (currentYm.month - 1);
  const effectiveAnchorIndex = Math.max(earliestIndex, Math.min(currentIndex, anchorIndex));
  const trackedMonths = Math.max(1, Math.min(monthsCount, currentIndex - effectiveAnchorIndex + 1));

  const windowTotalSpend = roundTo(
    trendSeries.reduce((sum, p) => sum + p.total_spend, 0),
    2
  );
  const activePurchaseMonths = trendSeries.filter((p) => p.total_spend > 0).length;
  const monthlySpendAvg = roundTo(windowTotalSpend / trackedMonths, 2);

  const allTimeTotalSpend = roundTo(
    allKnownInRows.reduce((sum, r) => sum + toNumber(r.tx.total_price), 0),
    2
  );
  const allTimeKnownQty = allKnownInRows.reduce((sum, r) => sum + toNumber(r.tx.base_qty_delta), 0);
  const overallAvgUnitPrice =
    allTimeKnownQty > 0 ? roundTo(allTimeTotalSpend / allTimeKnownQty, 2) : null;
  const latestPriceRow = allKnownInRows.find((r) => r.tx.unit_price !== null);
  const latestUnitPrice =
    latestPriceRow && latestPriceRow.tx.unit_price !== null
      ? roundTo(toNumber(latestPriceRow.tx.unit_price), 2)
      : null;

  // Burn rate
  const consumed = toNumber(burnOutRows[0]?.consumed);
  const effectiveStartMs = Math.max(targetItem.created_at.getTime(), windowStart.getTime());
  const burnWindowDays = Math.max((now.getTime() - effectiveStartMs) / MS_PER_DAY, 1.0);
  const dailyBurnRate = consumed > 0 ? roundTo(consumed / burnWindowDays, 3) : 0.0;
  const monthlyBurnQty = roundTo(dailyBurnRate * 30.0, 2);
  const currentStockNum = toNumber(targetItem.current_stock);
  const minStockNum = toNumber(targetItem.min_stock);

  let estimatedDaysRemaining: number | null;
  if (dailyBurnRate <= 0) {
    estimatedDaysRemaining = null;
  } else if (currentStockNum <= 0) {
    estimatedDaysRemaining = 0;
  } else {
    estimatedDaysRemaining = Math.floor(currentStockNum / dailyBurnRate);
  }

  const unitPriceRef = latestUnitPrice ?? overallAvgUnitPrice;
  const estimatedMonthlyCost =
    dailyBurnRate > 0 && unitPriceRef !== null
      ? roundTo(dailyBurnRate * 30.0 * unitPriceRef, 2)
      : null;

  // By brand/variant
  const brandGroups = new Map<string, typeof allKnownInRows>();
  for (const row of allKnownInRows) {
    const key = `${row.tx.item_brand_id ?? "null"}:${row.tx.item_variant_id ?? "null"}`;
    const list = brandGroups.get(key) ?? [];
    list.push(row);
    brandGroups.set(key, list);
  }

  const byBrand: ItemBrandComparisonRow[] = [...brandGroups.values()]
    .map((group) => {
      const latest = group[0];
      const spend = roundTo(
        group.reduce((sum, r) => sum + toNumber(r.tx.total_price), 0),
        2
      );
      const qty = roundTo(
        group.reduce((sum, r) => sum + toNumber(r.tx.base_qty_delta), 0),
        2
      );
      return {
        brand_id: latest.tx.item_brand_id ?? null,
        brand_name: latest.brandName ?? null,
        variant_id: latest.tx.item_variant_id ?? null,
        variant_name: latest.variantName ?? null,
        purchase_count: group.length,
        total_qty: qty,
        total_spend: spend,
        avg_unit_price: qty > 0 ? roundTo(spend / qty, 2) : null,
        latest_unit_price:
          latest.tx.unit_price !== null ? roundTo(toNumber(latest.tx.unit_price), 2) : null,
        latest_occurred_at: toIso8601(latest.tx.occurred_at),
      };
    })
    .sort((a, b) => {
      const priceA = a.avg_unit_price ?? Number.POSITIVE_INFINITY;
      const priceB = b.avg_unit_price ?? Number.POSITIVE_INFINITY;
      if (priceA !== priceB) return priceA - priceB;
      return b.total_spend - a.total_spend;
    });

  // Recent purchases
  const recentPurchases: ItemPurchaseHistoryRow[] = allKnownInRows
    .slice(0, RECENT_PURCHASE_LIMIT)
    .map((row, idx) => {
      const prevRow = allKnownInRows[idx + 1];
      const unitPrice = toNullableNumber(row.tx.unit_price);
      const prevUnitPrice = prevRow ? toNullableNumber(prevRow.tx.unit_price) : null;
      const deltaPercent =
        unitPrice !== null && prevUnitPrice !== null && prevUnitPrice > 0
          ? roundTo(((unitPrice - prevUnitPrice) / prevUnitPrice) * 100, 1)
          : null;

      return {
        id: row.tx.id,
        occurred_at: toIso8601(row.tx.occurred_at),
        input_qty: toNumber(row.tx.input_qty),
        input_unit: row.tx.input_unit,
        base_qty: toNumber(row.tx.base_qty_delta),
        total_price:
          row.tx.total_price !== null ? roundTo(toNumber(row.tx.total_price), 2) : null,
        unit_price: unitPrice !== null ? roundTo(unitPrice, 2) : null,
        delta_percent: deltaPercent,
        brand_name: row.brandName ?? null,
        variant_name: row.variantName ?? null,
        note: row.tx.note ?? null,
      };
    });

  return {
    timezone: tz,
    item: {
      id: targetItem.id,
      name: targetItem.name,
      category_id: targetItem.category_id ?? null,
      category_name: itemRow.categoryName ?? null,
      base_unit: targetItem.base_unit,
      current_stock: currentStockNum,
      min_stock: minStockNum,
      stock_status: computeStockStatus(currentStockNum, minStockNum),
      archived: targetItem.archived_at !== null,
    },
    month_summary: {
      month: selectedYm.key,
      total_spend: totalSpend,
      previous_month_spend: previousMonthSpend,
      mom_delta: momDelta,
      mom_percent: momPercent,
      known_tx_count: knownMonthIn.length,
      free_tx_count: freeTxCount,
      excluded_na_count: excludedNaCount,
      known_qty_in: knownQtyIn,
      total_qty_in: totalQtyIn,
      avg_unit_price: avgUnitPrice,
      avg_per_purchase: avgPerPurchase,
      out_tx_count: monthOutTxs.length,
      total_qty_out: totalQtyOut,
      reference_unit_price: referenceUnitPrice,
      reference_price_source: referencePriceSource,
      estimated_usage_cost: estimatedUsageCost,
    },
    averages: {
      window_months: monthsCount,
      tracked_months: trackedMonths,
      active_purchase_months: activePurchaseMonths,
      window_total_spend: windowTotalSpend,
      monthly_spend_avg: monthlySpendAvg,
      overall_avg_unit_price: overallAvgUnitPrice,
      latest_unit_price: latestUnitPrice,
      all_time_total_spend: allTimeTotalSpend,
      all_time_purchase_count: allKnownInRows.length,
    },
    burn_rate: {
      window_days: roundTo(burnWindowDays, 1),
      consumed_in_window: roundTo(consumed, 2),
      daily_burn_rate: dailyBurnRate,
      monthly_burn_qty: monthlyBurnQty,
      estimated_days_remaining: estimatedDaysRemaining,
      estimated_monthly_cost: estimatedMonthlyCost,
    },
    trends: trendSeries,
    by_brand: byBrand,
    recent_purchases: recentPurchases,
  };
}
