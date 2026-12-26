export interface CategorySpendRow {
  category_id: number | null;
  category_name: string;
  amount: number;
  percent: number;
  tx_count: number;
  usage_amount: number;
  usage_percent: number;
  out_tx_count: number;
}

export interface TopItemRow {
  item_id: number;
  item_name: string;
  base_unit: string;
  total_spend: number;
  total_qty: number;
  avg_unit_price: number | null;
  purchase_count: number;
}

export interface TopUsageItemRow {
  item_id: number;
  item_name: string;
  base_unit: string;
  usage_cost: number;
  total_qty_out: number;
  out_tx_count: number;
  reference_unit_price: number | null;
}

export interface MonthlySummaryResponse {
  month: string;
  timezone: string;
  total_spend: number;
  known_tx_count: number;
  free_tx_count: number;
  excluded_na_count: number;
  previous_month_spend: number;
  mom_delta: number;
  mom_percent: number | null;
  out_tx_count: number;
  total_usage_cost: number;
  previous_month_usage_cost: number;
  usage_mom_delta: number;
  usage_mom_percent: number | null;
  unpriced_out_tx_count: number;
  by_category: CategorySpendRow[];
  top_items: TopItemRow[];
  top_usage_items: TopUsageItemRow[];
}

export interface TrendMonthPoint {
  month: string;
  total_spend: number;
  excluded_na_count: number;
  purchase_count: number;
  estimated_usage_cost?: number | null;
  out_tx_count?: number;
  unpriced_out_tx_count?: number;
}

export interface SpendingTrendsResponse {
  timezone: string;
  months: TrendMonthPoint[];
}

export interface RunoutPrediction {
  item_id: number;
  item_name: string;
  base_unit: string;
  current_stock: number;
  consumed_in_window: number;
  window_days: number;
  daily_burn_rate: number;
  estimated_days_remaining: number;
}

export interface PriceChangeRow {
  item_id: number;
  item_name: string;
  base_unit: string;
  latest_unit_price: number;
  previous_unit_price: number;
  delta: number;
  delta_percent: number;
  latest_brand_name: string | null;
  latest_variant_name: string | null;
  latest_occurred_at: string;
  previous_occurred_at: string;
}

export interface InsightsResponse {
  window_days: number;
  runout_predictions: RunoutPrediction[];
  price_changes: PriceChangeRow[];
  top_spending_90d: TopItemRow[];
}

export interface ItemStatsItemInfo {
  id: number;
  name: string;
  category_id: number | null;
  category_name: string | null;
  base_unit: string;
  current_stock: number;
  min_stock: number;
  stock_status: "ok" | "low" | "out";
  archived: boolean;
}

export interface ItemMonthSummary {
  month: string;
  total_spend: number;
  previous_month_spend: number;
  mom_delta: number;
  mom_percent: number | null;
  known_tx_count: number;
  free_tx_count: number;
  excluded_na_count: number;
  known_qty_in: number;
  total_qty_in: number;
  avg_unit_price: number | null;
  avg_per_purchase: number | null;
  out_tx_count: number;
  total_qty_out: number;
  reference_unit_price: number | null;
  reference_price_source: "month_avg" | "latest_known" | null;
  estimated_usage_cost: number | null;
}

export interface ItemAverages {
  window_months: number;
  tracked_months: number;
  active_purchase_months: number;
  window_total_spend: number;
  monthly_spend_avg: number;
  overall_avg_unit_price: number | null;
  latest_unit_price: number | null;
  all_time_total_spend: number;
  all_time_purchase_count: number;
}

export interface ItemBurnRate {
  window_days: number;
  consumed_in_window: number;
  daily_burn_rate: number;
  monthly_burn_qty: number;
  estimated_days_remaining: number | null;
  estimated_monthly_cost: number | null;
}

export interface ItemTrendMonthPoint extends TrendMonthPoint {
  total_qty_in: number;
  total_qty_out: number;
  avg_unit_price: number | null;
}

export interface ItemBrandComparisonRow {
  brand_id: number | null;
  brand_name: string | null;
  variant_id: number | null;
  variant_name: string | null;
  purchase_count: number;
  total_qty: number;
  total_spend: number;
  avg_unit_price: number | null;
  latest_unit_price: number | null;
  latest_occurred_at: string;
}

export interface ItemPurchaseHistoryRow {
  id: number;
  occurred_at: string;
  input_qty: number;
  input_unit: string;
  base_qty: number;
  total_price: number | null;
  unit_price: number | null;
  delta_percent: number | null;
  brand_name: string | null;
  variant_name: string | null;
  note: string | null;
}

export interface ItemStatsResponse {
  timezone: string;
  item: ItemStatsItemInfo;
  month_summary: ItemMonthSummary;
  averages: ItemAverages;
  burn_rate: ItemBurnRate;
  trends: ItemTrendMonthPoint[];
  by_brand: ItemBrandComparisonRow[];
  recent_purchases: ItemPurchaseHistoryRow[];
}
