# frozen_string_literal: true

require "bigdecimal"

module Stock
  class CreateItemService
    def self.call(user:, attributes:, opening_stock: {})
      new(user: user, attributes: attributes, opening_stock: opening_stock).call
    end

    def initialize(user:, attributes:, opening_stock:)
      @user = user
      @attributes = attributes.to_h.symbolize_keys
      @opening_stock = opening_stock.to_h.symbolize_keys
    end

    def call
      item = nil
      ActiveRecord::Base.transaction do
        item = @user.items.create!(@attributes.merge(current_stock: 0))

        initial_qty = parse_initial_qty(@opening_stock[:initial_stock])
        if initial_qty.positive?
          RecordStockInService.call(
            item: item,
            user: @user,
            params: {
              input_qty: initial_qty,
              price_status: @opening_stock[:price_status].presence || "unknown",
              total_price: @opening_stock[:total_price],
              note: @opening_stock[:note].presence || "ยอดตั้งต้น",
              brand_id: @opening_stock[:brand_id],
              brand_name: @opening_stock[:brand_name],
              variant_id: @opening_stock[:variant_id],
              variant_name: @opening_stock[:variant_name]
            }
          )
        elsif @opening_stock[:brand_id].present? || @opening_stock[:brand_name].present? ||
              @opening_stock[:variant_id].present? || @opening_stock[:variant_name].present?
          ResolveBrandVariantService.call(
            item: item,
            user: @user,
            brand_id: @opening_stock[:brand_id],
            brand_name: @opening_stock[:brand_name],
            variant_id: @opening_stock[:variant_id],
            variant_name: @opening_stock[:variant_name]
          )
        end
        Alerts::SyncLowStockTaskService.call(item.reload)
      end

      item.reload
    end

    private

    def parse_initial_qty(raw)
      return BigDecimal("0") if raw.nil? || raw.to_s.strip.empty?

      qty = BigDecimal(raw.to_s.strip)
      raise Errors::ValidationError, "สต็อกเริ่มต้นต้องไม่ติดลบ" if qty.negative?

      qty
    rescue ArgumentError
      raise Errors::ValidationError, "สต็อกเริ่มต้นต้องเป็นตัวเลข"
    end
  end
end
