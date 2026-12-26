import { cookies } from "next/headers";
import { StatsWorkspace } from "@/components/stats/StatsWorkspace";
import { backendFetch } from "@/lib/backend";
import { sessionCookieName } from "@/lib/cookies";
import type {
  InsightsResponse,
  MonthlySummaryResponse,
  SpendingTrendsResponse,
} from "@/lib/stats-types";

export default async function StatsPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookieName())?.value;

  let monthly: MonthlySummaryResponse = {
    month: new Date().toISOString().slice(0, 7),
    timezone: "Asia/Bangkok",
    total_spend: 0,
    known_tx_count: 0,
    free_tx_count: 0,
    excluded_na_count: 0,
    previous_month_spend: 0,
    mom_delta: 0,
    mom_percent: null,
    out_tx_count: 0,
    by_category: [],
    top_items: [],
  };
  let trends: SpendingTrendsResponse = { timezone: "Asia/Bangkok", months: [] };
  let insights: InsightsResponse = {
    window_days: 90,
    runout_predictions: [],
    price_changes: [],
    top_spending_90d: [],
  };

  if (token) {
    try {
      const [mRes, tRes, iRes] = await Promise.all([
        backendFetch("/api/v1/stats/monthly", { token }),
        backendFetch("/api/v1/stats/trends", { token }),
        backendFetch("/api/v1/stats/insights", { token }),
      ]);
      if (mRes.ok) monthly = (await mRes.json()) as MonthlySummaryResponse;
      if (tRes.ok) trends = (await tRes.json()) as SpendingTrendsResponse;
      if (iRes.ok) insights = (await iRes.json()) as InsightsResponse;
    } catch {
      // Fallback to empty defaults on transient backend error
    }
  }

  return (
    <StatsWorkspace
      initialMonthly={monthly}
      initialTrends={trends}
      initialInsights={insights}
    />
  );
}
