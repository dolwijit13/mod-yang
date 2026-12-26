# frozen_string_literal: true

module Stats
  class ItemStatsService
    MONTH_FORMAT = /\A(\d{4})-(0[1-9]|1[0-2])\z/
    WINDOW_DAYS = 90
    RECENT_PURCHASE_LIMIT = 10

    def self.call(user:, item:, month: nil, months: 6, now: Time.current)
      new(user: user, item: item, month: month, months: months, now: now).call
    end

    def initialize(user:, item:, month:, months:, now:)
      @user = user
      @item = item
      @raw_month = month.to_s.strip.presence
      @months = months.to_i.clamp(1, 12)
      @now = now
    end

    def call
      tz = ActiveSupport::TimeZone[@user.timezone] || ActiveSupport::TimeZone["Asia/Bangkok"]
      month_str, month_start_local = resolve_month(tz)
      month_end_local = month_start_local.next_month

      base_scope = @user.stock_transactions.active.where(item_id: @item.id)
      all_known_in_txs = base_scope
        .where(tx_type: "in", price_status: "known")
        .where.not(total_price: nil)
        .includes(:item_brand, :item_variant)
        .order(occurred_at: :desc, id: :desc)
        .to_a

      trends_data = build_trends(base_scope, all_known_in_txs, tz)
      month_summary = build_month_summary(base_scope, all_known_in_txs, month_str, month_start_local, month_end_local)
      averages = build_averages(base_scope, all_known_in_txs, trends_data, tz)
      burn_rate = build_burn_rate(base_scope, averages[:latest_unit_price] || averages[:overall_avg_unit_price])

      {
        timezone: tz.name,
        item: {
          id: @item.id,
          name: @item.name,
          category_id: @item.category_id,
          category_name: @item.category&.name,
          base_unit: @item.base_unit,
          current_stock: @item.current_stock.to_f,
          min_stock: @item.min_stock.to_f,
          stock_status: @item.stock_status,
          archived: @item.archived?
        },
        month_summary: month_summary,
        averages: averages,
        burn_rate: burn_rate,
        trends: trends_data[:series],
        by_brand: build_by_brand(all_known_in_txs),
        recent_purchases: build_recent_purchases(all_known_in_txs)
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

    def build_month_summary(base_scope, all_known_in_txs, month_str, month_start_local, month_end_local)
      prev_start_local = month_start_local.prev_month
      current_range = month_start_local.utc...month_end_local.utc
      prev_range = prev_start_local.utc...month_start_local.utc

      in_txs = base_scope.where(tx_type: "in", occurred_at: current_range).to_a
      out_txs = base_scope.where(tx_type: "out", occurred_at: current_range).to_a

      known_txs = in_txs.select { |tx| tx.price_status == "known" && tx.total_price.present? }
      free_tx_count = in_txs.count { |tx| tx.price_status == "free" }
      excluded_na_count = in_txs.count { |tx| tx.price_status == "unknown" }

      total_spend = known_txs.sum { |tx| tx.total_price.to_f }.round(2)
      known_qty_in = known_txs.sum { |tx| tx.base_qty_delta.to_f }.round(2)
      total_qty_in = in_txs.sum { |tx| tx.base_qty_delta.to_f }.round(2)
      avg_unit_price = known_qty_in.positive? ? (total_spend / known_qty_in).round(2) : nil
      avg_per_purchase = known_txs.any? ? (total_spend / known_txs.size).round(2) : nil

      previous_month_spend = base_scope
        .where(tx_type: "in", price_status: "known", occurred_at: prev_range)
        .sum(:total_price)
        .to_f
        .round(2)

      mom_delta = (total_spend - previous_month_spend).round(2)
      mom_percent = previous_month_spend.positive? ? ((mom_delta / previous_month_spend) * 100).round(1) : nil

      out_tx_count = out_txs.size
      total_qty_out = out_txs.sum { |tx| tx.base_qty_delta.to_f.abs }.round(2)

      reference_unit_price, reference_price_source = resolve_reference_price(
        avg_unit_price, all_known_in_txs, month_end_local.utc
      )
      estimated_usage_cost = compute_estimated_usage_cost(total_qty_out, reference_unit_price)

      {
        month: month_str,
        total_spend: total_spend,
        previous_month_spend: previous_month_spend,
        mom_delta: mom_delta,
        mom_percent: mom_percent,
        known_tx_count: known_txs.size,
        free_tx_count: free_tx_count,
        excluded_na_count: excluded_na_count,
        known_qty_in: known_qty_in,
        total_qty_in: total_qty_in,
        avg_unit_price: avg_unit_price,
        avg_per_purchase: avg_per_purchase,
        out_tx_count: out_tx_count,
        total_qty_out: total_qty_out,
        reference_unit_price: reference_unit_price,
        reference_price_source: reference_price_source,
        estimated_usage_cost: estimated_usage_cost
      }
    end

    def resolve_reference_price(avg_unit_price, all_known_in_txs, month_end_utc)
      return [ avg_unit_price, "month_avg" ] if avg_unit_price.present?

      tx = all_known_in_txs.find { |t| t.unit_price.present? && t.occurred_at < month_end_utc }
      tx ||= all_known_in_txs.find { |t| t.unit_price.present? }
      return [ nil, nil ] unless tx

      [ tx.unit_price.to_f.round(2), "latest_known" ]
    end

    def compute_estimated_usage_cost(total_qty_out, reference_unit_price)
      return 0.0 if total_qty_out.zero?
      return nil if reference_unit_price.nil?

      (total_qty_out * reference_unit_price).round(2)
    end

    def build_trends(base_scope, all_known_in_txs, tz)
      local_now = @now.in_time_zone(tz)
      current_month_start = tz.local(local_now.year, local_now.month, 1, 0, 0, 0)
      earliest_start = current_month_start - (@months - 1).months
      next_month_start = current_month_start.next_month

      txs = base_scope
        .where(tx_type: %w[in out], occurred_at: earliest_start.utc...next_month_start.utc)
        .select(:tx_type, :occurred_at, :price_status, :total_price, :base_qty_delta)
        .to_a

      buckets = Hash.new do |h, k|
        h[k] = {
          total_spend: 0.0,
          known_qty_in: 0.0,
          total_qty_in: 0.0,
          total_qty_out: 0.0,
          excluded_na_count: 0,
          purchase_count: 0
        }
      end

      txs.each do |tx|
        key = tx.occurred_at.in_time_zone(tz).strftime("%Y-%m")
        bucket = buckets[key]
        if tx.tx_type == "in"
          bucket[:purchase_count] += 1
          bucket[:total_qty_in] += tx.base_qty_delta.to_f
          if tx.price_status == "known" && tx.total_price.present?
            bucket[:total_spend] += tx.total_price.to_f
            bucket[:known_qty_in] += tx.base_qty_delta.to_f
          elsif tx.price_status == "unknown"
            bucket[:excluded_na_count] += 1
          end
        else
          bucket[:total_qty_out] += tx.base_qty_delta.to_f.abs
        end
      end

      series = (0...@months).map do |offset|
        month_start = earliest_start + offset.months
        key = month_start.strftime("%Y-%m")
        bucket = buckets[key]
        total_spend = bucket[:total_spend].round(2)
        known_qty_in = bucket[:known_qty_in].round(2)
        total_qty_out = bucket[:total_qty_out].round(2)
        avg_unit_price = known_qty_in.positive? ? (total_spend / known_qty_in).round(2) : nil
        ref_price, = resolve_reference_price(avg_unit_price, all_known_in_txs, month_start.next_month.utc)
        {
          month: key,
          total_spend: total_spend,
          total_qty_in: bucket[:total_qty_in].round(2),
          total_qty_out: total_qty_out,
          avg_unit_price: avg_unit_price,
          estimated_usage_cost: compute_estimated_usage_cost(total_qty_out, ref_price),
          excluded_na_count: bucket[:excluded_na_count],
          purchase_count: bucket[:purchase_count]
        }
      end

      {
        series: series,
        earliest_start: earliest_start,
        current_month_start: current_month_start
      }
    end

    def build_averages(base_scope, all_known_in_txs, trends_data, tz)
      earliest_start = trends_data[:earliest_start]
      current_month_start = trends_data[:current_month_start]
      series = trends_data[:series]

      earliest_tx_time = base_scope.minimum(:occurred_at)
      anchor_time = [ @item.created_at, earliest_tx_time ].compact.min
      anchor_local = anchor_time.in_time_zone(tz)
      anchor_month_start = tz.local(anchor_local.year, anchor_local.month, 1, 0, 0, 0)

      effective_anchor =
        if anchor_month_start < earliest_start
          earliest_start
        elsif anchor_month_start > current_month_start
          current_month_start
        else
          anchor_month_start
        end

      tracked_months = (((current_month_start.year - effective_anchor.year) * 12) +
        (current_month_start.month - effective_anchor.month) + 1).clamp(1, @months)

      window_total_spend = series.sum { |point| point[:total_spend] }.round(2)
      active_purchase_months = series.count { |point| point[:total_spend].positive? }
      monthly_spend_avg = (window_total_spend / tracked_months).round(2)

      all_time_total_spend = all_known_in_txs.sum { |tx| tx.total_price.to_f }.round(2)
      all_time_known_qty = all_known_in_txs.sum { |tx| tx.base_qty_delta.to_f }
      overall_avg_unit_price = all_time_known_qty.positive? ? (all_time_total_spend / all_time_known_qty).round(2) : nil
      latest_price_tx = all_known_in_txs.find { |tx| tx.unit_price.present? }
      latest_unit_price = latest_price_tx&.unit_price&.to_f&.round(2)

      {
        window_months: @months,
        tracked_months: tracked_months,
        active_purchase_months: active_purchase_months,
        window_total_spend: window_total_spend,
        monthly_spend_avg: monthly_spend_avg,
        overall_avg_unit_price: overall_avg_unit_price,
        latest_unit_price: latest_unit_price,
        all_time_total_spend: all_time_total_spend,
        all_time_purchase_count: all_known_in_txs.size
      }
    end

    def build_burn_rate(base_scope, unit_price_ref)
      window_start = @now - WINDOW_DAYS.days
      consumed = base_scope
        .where(tx_type: "out", occurred_at: window_start..@now)
        .sum("ABS(base_qty_delta)")
        .to_f

      effective_start = [ @item.created_at, window_start ].max
      window_days = [ (@now - effective_start) / 1.day, 1.0 ].max
      daily_burn_rate = consumed.positive? ? (consumed / window_days).round(3) : 0.0
      monthly_burn_qty = (daily_burn_rate * 30.0).round(2)

      estimated_days_remaining =
        if !daily_burn_rate.positive?
          nil
        elsif @item.current_stock <= 0
          0
        else
          (@item.current_stock.to_f / daily_burn_rate).floor
        end

      estimated_monthly_cost =
        if daily_burn_rate.positive? && unit_price_ref.present?
          (daily_burn_rate * 30.0 * unit_price_ref).round(2)
        end

      {
        window_days: window_days.round(1),
        consumed_in_window: consumed.round(2),
        daily_burn_rate: daily_burn_rate,
        monthly_burn_qty: monthly_burn_qty,
        estimated_days_remaining: estimated_days_remaining,
        estimated_monthly_cost: estimated_monthly_cost
      }
    end

    def build_by_brand(all_known_in_txs)
      all_known_in_txs.group_by { |tx| [ tx.item_brand_id, tx.item_variant_id ] }.map do |_key, txs|
        latest = txs.first
        total_spend = txs.sum { |tx| tx.total_price.to_f }.round(2)
        total_qty = txs.sum { |tx| tx.base_qty_delta.to_f }.round(2)
        avg_unit_price = total_qty.positive? ? (total_spend / total_qty).round(2) : nil

        {
          brand_id: latest.item_brand_id,
          brand_name: latest.item_brand&.name,
          variant_id: latest.item_variant_id,
          variant_name: latest.item_variant&.name,
          purchase_count: txs.size,
          total_qty: total_qty,
          total_spend: total_spend,
          avg_unit_price: avg_unit_price,
          latest_unit_price: latest.unit_price&.to_f&.round(2),
          latest_occurred_at: latest.occurred_at.iso8601
        }
      end.sort_by { |row| [ row[:avg_unit_price] || Float::INFINITY, -row[:total_spend] ] }
    end

    def build_recent_purchases(all_known_in_txs)
      all_known_in_txs.first(RECENT_PURCHASE_LIMIT).each_with_index.map do |tx, idx|
        prev_tx = all_known_in_txs[idx + 1]
        delta_percent =
          if tx.unit_price.present? && prev_tx&.unit_price.present? && prev_tx.unit_price.to_f.positive?
            (((tx.unit_price.to_f - prev_tx.unit_price.to_f) / prev_tx.unit_price.to_f) * 100).round(1)
          end

        {
          id: tx.id,
          occurred_at: tx.occurred_at.iso8601,
          input_qty: tx.input_qty.to_f,
          input_unit: tx.input_unit,
          base_qty: tx.base_qty_delta.to_f,
          total_price: tx.total_price&.to_f&.round(2),
          unit_price: tx.unit_price&.to_f&.round(2),
          delta_percent: delta_percent,
          brand_name: tx.item_brand&.name,
          variant_name: tx.item_variant&.name,
          note: tx.note
        }
      end
    end
  end
end
