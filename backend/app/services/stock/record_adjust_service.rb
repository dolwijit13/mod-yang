# frozen_string_literal: true

require "bigdecimal"

module Stock
  class RecordAdjustService
    def self.call(item:, user:, params:)
      new(item: item, user: user, params: params).call
    end

    def initialize(item:, user:, params:)
      @item = item
      @user = user
      @params = params.to_h.symbolize_keys
    end

    def call
      new_stock = parse_decimal(@params[:new_stock])
      raise Errors::ValidationError, "ยอดสต็อกต้องไม่ติดลบ" if new_stock.negative?

      occurred_at = parse_occurred_at(@params[:occurred_at])
      note = @params[:note].to_s.strip.presence || "ปรับยอดสต็อก"

      transaction = nil
      ActiveRecord::Base.transaction do
        @item.with_lock do
          raise Errors::ValidationError, "ไม่สามารถปรับสต็อกของที่เก็บถาวรได้" if @item.archived?

          delta = (new_stock - BigDecimal(@item.current_stock.to_s)).round(2)
          raise Errors::ValidationError, "ยอดสต็อกใหม่เท่ากับยอดปัจจุบันแล้ว" if delta.zero?

          rounded_stock = new_stock.round(2)
          @item.update!(current_stock: rounded_stock)
          transaction = @item.stock_transactions.create!(
            user: @user,
            tx_type: "adjust",
            input_qty: delta.abs,
            input_unit: @item.base_unit,
            unit_multiplier: BigDecimal("1"),
            base_qty_delta: delta,
            stock_after: rounded_stock,
            price_status: "not_applicable",
            total_price: nil,
            unit_price: nil,
            note: note,
            occurred_at: occurred_at
          )
          Alerts::SyncLowStockTaskService.call(@item)
        end
      end

      { item: @item.reload, transaction: transaction }
    end

    private

    def parse_decimal(raw)
      raise Errors::ValidationError, "กรุณาระบุยอดสต็อกใหม่" if raw.nil? || raw.to_s.strip.empty?

      BigDecimal(raw.to_s.strip)
    rescue ArgumentError
      raise Errors::ValidationError, "ยอดสต็อกต้องเป็นตัวเลข"
    end

    def parse_occurred_at(raw)
      return Time.current if raw.blank?

      Time.zone.parse(raw.to_s) || raise(Errors::ValidationError, "รูปแบบวันที่ไม่ถูกต้อง")
    rescue ArgumentError
      raise Errors::ValidationError, "รูปแบบวันที่ไม่ถูกต้อง"
    end
  end
end
