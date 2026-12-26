# frozen_string_literal: true

module Stats
  class SpendingTrendsService
    def self.call(user:, months: 6, now: Time.current)
      new(user: user, months: months, now: now).call
    end

    def initialize(user:, months:, now:)
      @user = user
      @months = months.to_i.clamp(1, 12)
      @now = now
    end

    def call
      tz = ActiveSupport::TimeZone[@user.timezone] || ActiveSupport::TimeZone["Asia/Bangkok"]
      local_now = @now.in_time_zone(tz)
      current_month_start = tz.local(local_now.year, local_now.month, 1, 0, 0, 0)
      earliest_start = current_month_start - (@months - 1).months
      next_month_start = current_month_start.next_month

      txs = @user.stock_transactions
        .active
        .where(tx_type: %w[in out], occurred_at: earliest_start.utc...next_month_start.utc)
        .select(:item_id, :tx_type, :occurred_at, :price_status, :total_price, :base_qty_delta)
        .to_a

      in_txs, out_txs = txs.partition { |tx| tx.tx_type == "in" }
      out_by_month = out_txs.group_by { |tx| tx.occurred_at.in_time_zone(tz).strftime("%Y-%m") }
      usage_calculator = Stats::UsageCostCalculator.new(
        user: @user,
        item_ids: out_txs.map(&:item_id).uniq
      )

      buckets = Hash.new { |h, k| h[k] = { total_spend: 0.0, excluded_na_count: 0, purchase_count: 0 } }
      in_txs.each do |tx|
        key = tx.occurred_at.in_time_zone(tz).strftime("%Y-%m")
        buckets[key][:purchase_count] += 1
        if tx.price_status == "known" && tx.total_price.present?
          buckets[key][:total_spend] += tx.total_price.to_f
        elsif tx.price_status == "unknown"
          buckets[key][:excluded_na_count] += 1
        end
      end

      series = (0...@months).map do |offset|
        month_start = earliest_start + offset.months
        month_end = month_start.next_month
        key = month_start.strftime("%Y-%m")
        bucket = buckets[key]
        month_out_txs = out_by_month[key] || []
        usage = usage_calculator.estimate_for_month(
          out_txs: month_out_txs,
          month_start_utc: month_start.utc,
          month_end_utc: month_end.utc
        )
        {
          month: key,
          total_spend: bucket[:total_spend].round(2),
          excluded_na_count: bucket[:excluded_na_count],
          purchase_count: bucket[:purchase_count],
          estimated_usage_cost: usage[:total_usage_cost],
          out_tx_count: month_out_txs.size,
          unpriced_out_tx_count: usage[:unpriced_out_tx_count]
        }
      end

      {
        timezone: tz.name,
        months: series
      }
    end
  end
end
