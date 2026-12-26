# frozen_string_literal: true

require "bigdecimal"

module Stock
  class RecordStockInService
    ALLOWED_PRICE_STATUSES = %w[known unknown free].freeze

    def self.call(item:, user:, params:)
      new(item: item, user: user, params: params).call
    end

    def initialize(item:, user:, params:)
      @item = item
      @user = user
      @params = params.to_h.symbolize_keys
    end

    def call
      input_qty = parse_decimal(@params[:input_qty], field: "จำนวน")
      raise Errors::ValidationError, "จำนวนต้องมากกว่า 0" unless input_qty.positive?

      price_status = (@params[:price_status].presence || "unknown").to_s
      unless ALLOWED_PRICE_STATUSES.include?(price_status)
        raise Errors::ValidationError, "สถานะราคาไม่ถูกต้อง"
      end

      occurred_at = parse_occurred_at(@params[:occurred_at])
      note = @params[:note].to_s.strip.presence

      transaction = nil
      ActiveRecord::Base.transaction do
        @item.with_lock do
          raise Errors::ValidationError, "ไม่สามารถเติมสต็อกของที่เก็บถาวรได้" if @item.archived?

          input_unit, multiplier = resolve_unit_and_multiplier!
          base_qty_delta = (input_qty * multiplier).round(2)
          raise Errors::ValidationError, "จำนวนที่แปลงแล้วต้องมากกว่า 0" unless base_qty_delta.positive?

          total_price, unit_price = resolve_prices!(price_status, base_qty_delta)
          brand, variant = ResolveBrandVariantService.call(
            item: @item,
            user: @user,
            brand_id: @params[:brand_id],
            brand_name: @params[:brand_name],
            variant_id: @params[:variant_id],
            variant_name: @params[:variant_name]
          )
          new_stock = (@item.current_stock + base_qty_delta).round(2)

          @item.update!(current_stock: new_stock)
          transaction = @item.stock_transactions.create!(
            user: @user,
            item_brand: brand,
            item_variant: variant,
            tx_type: "in",
            input_qty: input_qty,
            input_unit: input_unit,
            unit_multiplier: multiplier,
            base_qty_delta: base_qty_delta,
            stock_after: new_stock,
            price_status: price_status,
            total_price: total_price,
            unit_price: unit_price,
            note: note,
            occurred_at: occurred_at
          )
          Alerts::SyncLowStockTaskService.call(@item)
        end
      end

      { item: @item.reload, transaction: transaction }
    end

    private

    def resolve_unit_and_multiplier!
      use_pack = ActiveModel::Type::Boolean.new.cast(@params[:use_pack])
      if use_pack
        if @item.default_pack_unit.blank? || @item.default_pack_size.blank?
          raise Errors::ValidationError, "รายการนี้ยังไม่ได้ตั้งค่าหน่วยแพ็ค/ลัง"
        end

        return [ @item.default_pack_unit, BigDecimal(@item.default_pack_size.to_s) ]
      end

      if @params[:unit_multiplier].present?
        multiplier = parse_decimal(@params[:unit_multiplier], field: "ตัวคูณหน่วย")
        raise Errors::ValidationError, "ตัวคูณหน่วยต้องมากกว่า 0" unless multiplier.positive?

        unit = @params[:input_unit].to_s.strip.presence || @item.base_unit
        return [ unit, multiplier ]
      end

      [ @item.base_unit, BigDecimal("1") ]
    end

    def resolve_prices!(price_status, base_qty_delta)
      case price_status
      when "unknown"
        [ nil, nil ]
      when "free"
        [ BigDecimal("0"), BigDecimal("0") ]
      when "known"
        if @params[:total_price].nil? || @params[:total_price].to_s.strip.empty?
          raise Errors::ValidationError, "กรุณาระบุราคารวม หรือเลือก N/A / ฟรี"
        end

        total = parse_decimal(@params[:total_price], field: "ราคารวม")
        raise Errors::ValidationError, "ราคารวมต้องไม่ติดลบ" if total.negative?

        unit = (total / base_qty_delta).round(4)
        [ total.round(2), unit ]
      end
    end

    def parse_decimal(raw, field:)
      raise Errors::ValidationError, "กรุณาระบุ#{field}" if raw.nil? || raw.to_s.strip.empty?

      BigDecimal(raw.to_s.strip)
    rescue ArgumentError
      raise Errors::ValidationError, "#{field}ต้องเป็นตัวเลข"
    end

    def parse_occurred_at(raw)
      return Time.current if raw.blank?

      Time.zone.parse(raw.to_s) || raise(Errors::ValidationError, "รูปแบบวันที่ไม่ถูกต้อง")
    rescue ArgumentError
      raise Errors::ValidationError, "รูปแบบวันที่ไม่ถูกต้อง"
    end
  end
end
