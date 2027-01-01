import { Suspense } from "react";
import { StatsWorkspace } from "@/components/stats/StatsWorkspace";
import { StatsSkeleton } from "@/components/ui/PageSkeletons";
import { getServerAuth } from "@/lib/server-auth";
import { isValidItemIdParam, isValidMonthParam } from "@/lib/stats-format";
import type {
  InsightsResponse,
  ItemStatsResponse,
  MonthlySummaryResponse,
  SpendingTrendsResponse,
} from "@/lib/stats-types";
import {
  getActionableInsights,
  getItemStats,
  getMonthlySummary,
  getSpendingTrends,
} from "@/server/services/stats";

interface StatsPageProps {
  searchParams?: Promise<{ item_id?: string; month?: string }>;
}

async function StatsContent({ searchParams }: StatsPageProps) {
  const { userRow } = await getServerAuth();
  const resolvedParams = searchParams ? await searchParams : {};
  const validMonth = isValidMonthParam(resolvedParams.month)
    ? resolvedParams.month
    : undefined;
  const validItemId = isValidItemIdParam(resolvedParams.item_id)
    ? Number(resolvedParams.item_id)
    : undefined;

  let monthly: MonthlySummaryResponse = {
    month: validMonth ?? new Date().toISOString().slice(0, 7),
    timezone: userRow.timezone || "Asia/Bangkok",
    total_spend: 0,
    known_tx_count: 0,
    free_tx_count: 0,
    excluded_na_count: 0,
    previous_month_spend: 0,
    mom_delta: 0,
    mom_percent: null,
    out_tx_count: 0,
    total_usage_cost: 0,
    previous_month_usage_cost: 0,
    usage_mom_delta: 0,
    usage_mom_percent: null,
    unpriced_out_tx_count: 0,
    by_category: [],
    top_items: [],
    top_usage_items: [],
  };
  let trends: SpendingTrendsResponse = {
    timezone: userRow.timezone || "Asia/Bangkok",
    months: [],
  };
  let insights: InsightsResponse = {
    window_days: 90,
    runout_predictions: [],
    price_changes: [],
    top_spending_90d: [],
  };
  let initialItemStats: ItemStatsResponse | null = null;

  try {
    const [mRes, tRes, iRes, itemRes] = await Promise.all([
      getMonthlySummary(userRow, { month: validMonth }),
      getSpendingTrends(userRow),
      getActionableInsights(userRow),
      validItemId
        ? getItemStats(userRow, validItemId, { month: validMonth }).catch((err) => {
            console.error(
              "[stats/page] item_stats_failed",
              err instanceof Error ? err.message : String(err)
            );
            return null;
          })
        : Promise.resolve(null),
    ]);
    monthly = mRes;
    trends = tRes;
    insights = iRes;
    initialItemStats = itemRes;
  } catch (err) {
    console.error(
      "[stats/page] load_failed",
      err instanceof Error ? err.message : String(err)
    );
  }

  return (
    <StatsWorkspace
      initialMonthly={monthly}
      initialTrends={trends}
      initialInsights={insights}
      initialItemStats={initialItemStats}
    />
  );
}

export default function StatsPage({ searchParams }: StatsPageProps) {
  return (
    <Suspense fallback={<StatsSkeleton />}>
      <StatsContent searchParams={searchParams} />
    </Suspense>
  );
}
