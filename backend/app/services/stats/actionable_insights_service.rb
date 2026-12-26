# frozen_string_literal: true

module Stats
  class ActionableInsightsService
    WINDOW_DAYS = 90

    def self.call(user:, now: Time.current)
      new(user: user, now: now).call
    end

    def initialize(user:, now:)
      @user = user
      @now = now
    end

    def call
      window_start = @now - WINDOW_DAYS.days
      {
        window_days: WINDOW_DAYS,
        runout_predictions: build_runout_predictions(window_start),
        price_changes: build_price_changes,
        top_spending_90d: build_top_spending(window_start)
      }
    end

    private

    def build_runout_predictions(window_start)
      active_items = @user.items.active.where("current_stock > 0").to_a
      return [] if active_items.empty?

      consumed_by_item = @user.stock_transactions
        .active
        .where(tx_type: "out", item_id: active_items.map(&:id), occurred_at: window_start..@now)
        .group(:item_id)
        .sum("ABS(base_qty_delta)")

      active_items.filter_map do |item|
        consumed = consumed_by_item[item.id].to_f
        next unless consumed.positive?

        effective_start = [ item.created_at, window_start ].max
        window_days = [ (@now - effective_start) / 1.day, 1.0 ].max
        daily_burn_rate = (consumed / window_days).round(3)
        next unless daily_burn_rate.positive?

        estimated_days = (item.current_stock.to_f / daily_burn_rate).floor
        {
          item_id: item.id,
          item_name: item.name,
          base_unit: item.base_unit,
          current_stock: item.current_stock.to_f,
          consumed_in_window: consumed.round(2),
          window_days: window_days.round(1),
          daily_burn_rate: daily_burn_rate,
          estimated_days_remaining: estimated_days
        }
      end.sort_by { |row| [ row[:estimated_days_remaining], row[:item_name] ] }.first(6)
    end

    def build_price_changes
      known_txs = @user.stock_transactions
        .active
        .where(tx_type: "in", price_status: "known")
        .where.not(unit_price: nil)
        .includes(:item, :item_brand, :item_variant)
        .order(occurred_at: :desc, id: :desc)
        .to_a

      known_txs.group_by(&:item).filter_map do |item, txs|
        next if txs.size < 2

        latest = txs[0]
        previous = txs[1]
        latest_price = latest.unit_price.to_f
        prev_price = previous.unit_price.to_f
        next unless prev_price.positive?

        delta = (latest_price - prev_price).round(4)
        delta_percent = ((delta / prev_price) * 100).round(1)
        next if delta_percent.zero?

        {
          item_id: item.id,
          item_name: item.name,
          base_unit: item.base_unit,
          latest_unit_price: latest_price.round(2),
          previous_unit_price: prev_price.round(2),
          delta: delta.round(2),
          delta_percent: delta_percent,
          latest_brand_name: latest.item_brand&.name,
          latest_variant_name: latest.item_variant&.name,
          latest_occurred_at: latest.occurred_at.iso8601,
          previous_occurred_at: previous.occurred_at.iso8601
        }
      end.sort_by { |row| -row[:delta_percent].abs }.first(8)
    end

    def build_top_spending(window_start)
      txs = @user.stock_transactions
        .active
        .where(tx_type: "in", price_status: "known", occurred_at: window_start..@now)
        .where.not(total_price: nil)
        .includes(:item)
        .to_a

      txs.group_by(&:item).map do |item, item_txs|
        total_spend = item_txs.sum { |t| t.total_price.to_f }.round(2)
        total_qty = item_txs.sum { |t| t.base_qty_delta.to_f }.round(2)
        {
          item_id: item.id,
          item_name: item.name,
          base_unit: item.base_unit,
          total_spend: total_spend,
          total_qty: total_qty,
          avg_unit_price: total_qty.positive? ? (total_spend / total_qty).round(2) : nil,
          purchase_count: item_txs.size
        }
      end.sort_by { |row| [ -row[:total_spend], row[:item_name] ] }.first(5)
    end
  end
end
