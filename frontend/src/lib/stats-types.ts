export interface CategorySpendRow {
  category_id: number | null;
  category_name: string;
  amount: number;
  percent: number;
  tx_count: number;
}

export interface TopItemRow {
  item_id: number;
  item_name: string;
  base_unit: string;
  total_spend: number;
  total_qty: number;
  purchase_count: number;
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
  by_category: CategorySpendRow[];
  top_items: TopItemRow[];
}

export interface TrendMonthPoint {
  month: string;
  total_spend: number;
  excluded_na_count: number;
  purchase_count: number;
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
