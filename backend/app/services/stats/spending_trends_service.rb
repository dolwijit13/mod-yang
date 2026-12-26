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
        .where(tx_type: "in", occurred_at: earliest_start.utc...next_month_start.utc)
        .select(:occurred_at, :price_status, :total_price)
        .to_a

      buckets = Hash.new { |h, k| h[k] = { total_spend: 0.0, excluded_na_count: 0, purchase_count: 0 } }
      txs.each do |tx|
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
        key = month_start.strftime("%Y-%m")
        bucket = buckets[key]
        {
          month: key,
          total_spend: bucket[:total_spend].round(2),
          excluded_na_count: bucket[:excluded_na_count],
          purchase_count: bucket[:purchase_count]
        }
      end

      {
        timezone: tz.name,
        months: series
      }
    end
  end
end
