import { Suspense } from "react";
import { cookies } from "next/headers";
import { StatsWorkspace } from "@/components/stats/StatsWorkspace";
import { StatsSkeleton } from "@/components/ui/PageSkeletons";
import { backendFetch } from "@/lib/backend";
import { sessionCookieName } from "@/lib/cookies";
import { isValidItemIdParam, isValidMonthParam } from "@/lib/stats-format";
import type {
  InsightsResponse,
  ItemStatsResponse,
  MonthlySummaryResponse,
  SpendingTrendsResponse,
} from "@/lib/stats-types";

interface StatsPageProps {
  searchParams?: Promise<{ item_id?: string; month?: string }>;
}

async function StatsContent({ searchParams }: StatsPageProps) {
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookieName())?.value;
  const resolvedParams = searchParams ? await searchParams : {};
  const validMonth = isValidMonthParam(resolvedParams.month)
    ? resolvedParams.month
    : undefined;
  const validItemId = isValidItemIdParam(resolvedParams.item_id)
    ? resolvedParams.item_id
    : undefined;

  let monthly: MonthlySummaryResponse = {
    month: validMonth ?? new Date().toISOString().slice(0, 7),
    timezone: "Asia/Bangkok",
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
  let trends: SpendingTrendsResponse = { timezone: "Asia/Bangkok", months: [] };
  let insights: InsightsResponse = {
    window_days: 90,
    runout_predictions: [],
    price_changes: [],
    top_spending_90d: [],
  };
  let initialItemStats: ItemStatsResponse | null = null;

  if (token) {
    try {
      const monthQuery = validMonth
        ? `?month=${encodeURIComponent(validMonth)}`
        : "";
      const requests: Promise<Response>[] = [
        backendFetch(`/api/v1/stats/monthly${monthQuery}`, { token }),
        backendFetch("/api/v1/stats/trends", { token }),
        backendFetch("/api/v1/stats/insights", { token }),
      ];
      if (validItemId) {
        requests.push(
          backendFetch(
            `/api/v1/stats/items/${encodeURIComponent(validItemId)}${monthQuery}`,
            { token }
          )
        );
      }
      const [mRes, tRes, iRes, itemRes] = await Promise.all(requests);
      if (mRes.ok) monthly = (await mRes.json()) as MonthlySummaryResponse;
      if (tRes.ok) trends = (await tRes.json()) as SpendingTrendsResponse;
      if (iRes.ok) insights = (await iRes.json()) as InsightsResponse;
      if (itemRes?.ok) {
        initialItemStats = (await itemRes.json()) as ItemStatsResponse;
      }
    } catch {
      // Fallback to empty defaults on transient backend error
    }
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
