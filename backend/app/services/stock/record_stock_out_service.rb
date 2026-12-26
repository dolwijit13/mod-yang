# frozen_string_literal: true

require "bigdecimal"

module Stock
  class RecordStockOutService
    def self.call(item:, user:, params: {})
      new(item: item, user: user, params: params).call
    end

    def initialize(item:, user:, params:)
      @item = item
      @user = user
      @params = params.to_h.symbolize_keys
    end

    def call
      raw_qty = @params.key?(:input_qty) && !@params[:input_qty].nil? ? @params[:input_qty] : 1
      input_qty = parse_decimal(raw_qty)
      raise Errors::ValidationError, "จำนวนต้องมากกว่า 0" unless input_qty.positive?

      occurred_at = parse_occurred_at(@params[:occurred_at])
      note = @params[:note].to_s.strip.presence

      transaction = nil
      hit_zero = false
      ActiveRecord::Base.transaction do
        @item.with_lock do
          raise Errors::ValidationError, "ไม่สามารถตัดสต็อกของที่เก็บถาวรได้" if @item.archived?

          if @item.current_stock <= 0
            raise Errors::ValidationError.new("สต็อกหมดแล้ว", code: "out_of_stock")
          end

          previous_stock = @item.current_stock
          consumed = [ input_qty, BigDecimal(@item.current_stock.to_s) ].min.round(2)
          new_stock = (@item.current_stock - consumed).round(2)
          hit_zero = previous_stock.positive? && new_stock.zero?

          @item.update!(current_stock: new_stock)
          transaction = @item.stock_transactions.create!(
            user: @user,
            tx_type: "out",
            input_qty: consumed,
            input_unit: @item.base_unit,
            unit_multiplier: BigDecimal("1"),
            base_qty_delta: -consumed,
            stock_after: new_stock,
            price_status: "not_applicable",
            total_price: nil,
            unit_price: nil,
            note: note,
            occurred_at: occurred_at
          )
          Alerts::SyncLowStockTaskService.call(@item)
        end
      end

      Notifications::SendZeroStockAlertService.call(item: @item.reload) if hit_zero

      { item: @item.reload, transaction: transaction }
    end

    private

    def parse_decimal(raw)
      BigDecimal(raw.to_s.strip)
    rescue ArgumentError
      raise Errors::ValidationError, "จำนวนต้องเป็นตัวเลข"
    end

    def parse_occurred_at(raw)
      return Time.current if raw.blank?

      Time.zone.parse(raw.to_s) || raise(Errors::ValidationError, "รูปแบบวันที่ไม่ถูกต้อง")
    rescue ArgumentError
      raise Errors::ValidationError, "รูปแบบวันที่ไม่ถูกต้อง"
    end
  end
end
