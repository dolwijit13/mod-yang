# frozen_string_literal: true

module Stats
  class MonthlySummaryService
    MONTH_FORMAT = /\A(\d{4})-(0[1-9]|1[0-2])\z/

    def self.call(user:, month: nil, now: Time.current)
      new(user: user, month: month, now: now).call
    end

    def initialize(user:, month:, now:)
      @user = user
      @raw_month = month.to_s.strip.presence
      @now = now
    end

    def call
      tz = ActiveSupport::TimeZone[@user.timezone] || ActiveSupport::TimeZone["Asia/Bangkok"]
      month_str, month_start_local = resolve_month(tz)
      month_end_local = month_start_local.next_month
      prev_start_local = month_start_local.prev_month

      current_range = month_start_local.utc...month_end_local.utc
      prev_range = prev_start_local.utc...month_start_local.utc

      in_txs = @user.stock_transactions
        .active
        .where(tx_type: "in", occurred_at: current_range)
        .includes(item: :category)
        .to_a

      known_txs = in_txs.select { |tx| tx.price_status == "known" && tx.total_price.present? }
      free_tx_count = in_txs.count { |tx| tx.price_status == "free" }
      excluded_na_count = in_txs.count { |tx| tx.price_status == "unknown" }
      total_spend = known_txs.sum { |tx| tx.total_price.to_f }.round(2)

      previous_month_spend = @user.stock_transactions
        .active
        .where(tx_type: "in", price_status: "known", occurred_at: prev_range)
        .sum(:total_price)
        .to_f
        .round(2)

      mom_delta = (total_spend - previous_month_spend).round(2)
      mom_percent = previous_month_spend.positive? ? ((mom_delta / previous_month_spend) * 100).round(1) : nil

      out_tx_count = @user.stock_transactions
        .active
        .where(tx_type: "out", occurred_at: current_range)
        .count

      {
        month: month_str,
        timezone: tz.name,
        total_spend: total_spend,
        known_tx_count: known_txs.size,
        free_tx_count: free_tx_count,
        excluded_na_count: excluded_na_count,
        previous_month_spend: previous_month_spend,
        mom_delta: mom_delta,
        mom_percent: mom_percent,
        out_tx_count: out_tx_count,
        by_category: build_category_breakdown(known_txs, total_spend),
        top_items: build_top_items(known_txs)
      }
    end

    private

    def resolve_month(tz)
      if @raw_month.nil?
        local_now = @now.in_time_zone(tz)
        start_local = tz.local(local_now.year, local_now.month, 1, 0, 0, 0)
        return [ start_local.strftime("%Y-%m"), start_local ]
      end

      match = MONTH_FORMAT.match(@raw_month)
      raise Stock::Errors::ValidationError, "รูปแบบเดือนต้องเป็น YYYY-MM" unless match

      year = match[1].to_i
      month_num = match[2].to_i
      start_local = tz.local(year, month_num, 1, 0, 0, 0)
      [ @raw_month, start_local ]
    end

    def build_category_breakdown(known_txs, total_spend)
      grouped = known_txs.group_by { |tx| tx.item.category }
      grouped.map do |category, txs|
        amount = txs.sum { |tx| tx.total_price.to_f }.round(2)
        percent = total_spend.positive? ? ((amount / total_spend) * 100).round(1) : 0.0
        {
          category_id: category&.id,
          category_name: category&.name || "ไม่ระบุหมวด",
          amount: amount,
          percent: percent,
          tx_count: txs.size
        }
      end.sort_by { |row| [ -row[:amount], row[:category_name] ] }
    end

    def build_top_items(known_txs)
      grouped = known_txs.group_by(&:item)
      grouped.map do |item, txs|
        total_spend = txs.sum { |tx| tx.total_price.to_f }.round(2)
        total_qty = txs.sum { |tx| tx.base_qty_delta.to_f }.round(2)
        {
          item_id: item.id,
          item_name: item.name,
          base_unit: item.base_unit,
          total_spend: total_spend,
          total_qty: total_qty,
          avg_unit_price: total_qty.positive? ? (total_spend / total_qty).round(2) : nil,
          purchase_count: txs.size
        }
      end.sort_by { |row| [ -row[:total_spend], row[:item_name] ] }.first(5)
    end
  end
end
