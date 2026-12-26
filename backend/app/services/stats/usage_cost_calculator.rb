# frozen_string_literal: true

module Stats
  class UsageCostCalculator
    def initialize(user:, item_ids:)
      @user = user
      unique_ids = Array(item_ids).compact.uniq
      @known_in_by_item =
        if unique_ids.empty?
          {}
        else
          @user.stock_transactions
            .active
            .where(tx_type: "in", price_status: "known", item_id: unique_ids)
            .where.not(total_price: nil)
            .select(:item_id, :occurred_at, :total_price, :base_qty_delta, :unit_price)
            .order(occurred_at: :desc, id: :desc)
            .to_a
            .group_by(&:item_id)
        end
    end

    def reference_unit_price(item_id, month_start_utc, month_end_utc)
      txs = @known_in_by_item[item_id]
      return nil if txs.blank?

      month_txs = txs.select { |tx| tx.occurred_at >= month_start_utc && tx.occurred_at < month_end_utc }
      if month_txs.any?
        month_qty = month_txs.sum { |tx| tx.base_qty_delta.to_f }
        month_spend = month_txs.sum { |tx| tx.total_price.to_f }
        return (month_spend / month_qty).round(4) if month_qty.positive?
      end

      prior_tx = txs.find { |tx| tx.unit_price.present? && tx.occurred_at < month_end_utc }
      prior_tx ||= txs.find { |tx| tx.unit_price.present? }
      prior_tx&.unit_price&.to_f&.round(4)
    end

    def estimate_for_month(out_txs:, month_start_utc:, month_end_utc:)
      total_usage_cost = 0.0
      priced_out_tx_count = 0
      unpriced_out_tx_count = 0
      by_item = {}

      out_txs.group_by(&:item_id).each do |item_id, txs|
        qty_out = txs.sum { |tx| tx.base_qty_delta.to_f.abs }
        ref_price = reference_unit_price(item_id, month_start_utc, month_end_utc)

        if ref_price.present?
          usage_cost = (qty_out * ref_price).round(2)
          total_usage_cost += usage_cost
          priced_out_tx_count += txs.size
        else
          usage_cost = nil
          unpriced_out_tx_count += txs.size
        end

        by_item[item_id] = {
          usage_cost: usage_cost,
          qty_out: qty_out.round(2),
          out_tx_count: txs.size,
          reference_unit_price: ref_price&.round(2)
        }
      end

      {
        total_usage_cost: total_usage_cost.round(2),
        priced_out_tx_count: priced_out_tx_count,
        unpriced_out_tx_count: unpriced_out_tx_count,
        by_item: by_item
      }
    end
  end
end
