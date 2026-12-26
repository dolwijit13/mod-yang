# frozen_string_literal: true

module Alerts
  class SyncLowStockTaskService
    def self.call(item)
      new(item).call
    end

    def initialize(item)
      @item = item
    end

    def call
      pending_task = AlertTask.find_by(
        user_id: @item.user_id,
        source_type: "low_stock",
        source_id: @item.id,
        status: "pending"
      )

      if @item.archived? || @item.current_stock > @item.min_stock
        if pending_task
          pending_task.update!(status: "completed", resolved_at: Time.current)
        end
        return nil
      end

      title = "ซื้อ #{@item.name}"
      detail = build_detail

      if pending_task
        pending_task.update!(title: title, detail: detail) if pending_task.title != title || pending_task.detail != detail
        return pending_task
      end

      AlertTask.create!(
        user_id: @item.user_id,
        source_type: "low_stock",
        source_id: @item.id,
        title: title,
        detail: detail,
        status: "pending"
      )
    rescue ActiveRecord::RecordNotUnique
      AlertTask.find_by(
        user_id: @item.user_id,
        source_type: "low_stock",
        source_id: @item.id,
        status: "pending"
      )
    end

    private

    def build_detail
      remaining = format_qty(@item.current_stock)
      threshold = format_qty(@item.min_stock)
      if @item.current_stock <= 0
        "หมดแล้ว (เหลือ 0 #{@item.base_unit})"
      else
        "เหลือ #{remaining} #{@item.base_unit} (เตือนเมื่อ ≤ #{threshold})"
      end
    end

    def format_qty(value)
      num = value.to_f
      (num % 1).zero? ? num.to_i.to_s : format("%.2f", num).sub(/\.?0+$/, "")
    end
  end
end
