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

      out_txs = @user.stock_transactions
        .active
        .where(tx_type: "out", occurred_at: current_range)
        .includes(item: :category)
        .to_a

      prev_out_txs = @user.stock_transactions
        .active
        .where(tx_type: "out", occurred_at: prev_range)
        .select(:item_id, :base_qty_delta)
        .to_a

      usage_calculator = Stats::UsageCostCalculator.new(
        user: @user,
        item_ids: (out_txs.map(&:item_id) + prev_out_txs.map(&:item_id)).uniq
      )
      current_usage = usage_calculator.estimate_for_month(
        out_txs: out_txs,
        month_start_utc: month_start_local.utc,
        month_end_utc: month_end_local.utc
      )
      prev_usage = usage_calculator.estimate_for_month(
        out_txs: prev_out_txs,
        month_start_utc: prev_start_local.utc,
        month_end_utc: month_start_local.utc
      )

      total_usage_cost = current_usage[:total_usage_cost]
      previous_month_usage_cost = prev_usage[:total_usage_cost]
      usage_mom_delta = (total_usage_cost - previous_month_usage_cost).round(2)
      usage_mom_percent =
        if previous_month_usage_cost.positive?
          ((usage_mom_delta / previous_month_usage_cost) * 100).round(1)
        end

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
        out_tx_count: out_txs.size,
        total_usage_cost: total_usage_cost,
        previous_month_usage_cost: previous_month_usage_cost,
        usage_mom_delta: usage_mom_delta,
        usage_mom_percent: usage_mom_percent,
        unpriced_out_tx_count: current_usage[:unpriced_out_tx_count],
        by_category: build_category_breakdown(known_txs, total_spend, out_txs, current_usage),
        top_items: build_top_items(known_txs),
        top_usage_items: build_top_usage_items(out_txs, current_usage)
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

    def build_category_breakdown(known_txs, total_spend, out_txs, current_usage)
      total_usage_cost = current_usage[:total_usage_cost]
      spend_by_category = known_txs.group_by { |tx| tx.item.category }
      usage_by_category = Hash.new { |h, k| h[k] = { amount: 0.0, out_tx_count: 0 } }

      out_txs.group_by(&:item).each do |item, item_out_txs|
        item_usage = current_usage[:by_item][item.id]
        next unless item_usage && item_usage[:usage_cost].present?

        category = item.category
        usage_by_category[category][:amount] += item_usage[:usage_cost]
        usage_by_category[category][:out_tx_count] += item_out_txs.size
      end

      categories = (spend_by_category.keys + usage_by_category.keys).uniq
      categories.map do |category|
        txs = spend_by_category[category] || []
        amount = txs.sum { |tx| tx.total_price.to_f }.round(2)
        percent = total_spend.positive? ? ((amount / total_spend) * 100).round(1) : 0.0
        usage_bucket = usage_by_category[category]
        usage_amount = usage_bucket[:amount].round(2)
        usage_percent = total_usage_cost.positive? ? ((usage_amount / total_usage_cost) * 100).round(1) : 0.0
        {
          category_id: category&.id,
          category_name: category&.name || "ไม่ระบุหมวด",
          amount: amount,
          percent: percent,
          tx_count: txs.size,
          usage_amount: usage_amount,
          usage_percent: usage_percent,
          out_tx_count: usage_bucket[:out_tx_count]
        }
      end.sort_by { |row| [ -row[:amount], -row[:usage_amount], row[:category_name] ] }
    end

    def build_top_usage_items(out_txs, current_usage)
      items_by_id = out_txs.map(&:item).uniq.index_by(&:id)
      current_usage[:by_item].filter_map do |item_id, stats|
        next unless stats[:usage_cost].present? && stats[:usage_cost].positive?

        item = items_by_id[item_id]
        next unless item

        {
          item_id: item.id,
          item_name: item.name,
          base_unit: item.base_unit,
          usage_cost: stats[:usage_cost],
          total_qty_out: stats[:qty_out],
          out_tx_count: stats[:out_tx_count],
          reference_unit_price: stats[:reference_unit_price]
        }
      end.sort_by { |row| [ -row[:usage_cost], row[:item_name] ] }.first(5)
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
