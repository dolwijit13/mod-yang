# frozen_string_literal: true

module Stock
  class UndoTransactionService
    def self.call(transaction:, user:)
      new(transaction: transaction, user: user).call
    end

    def initialize(transaction:, user:)
      @transaction = transaction
      @user = user
    end

    def call
      raise Errors::ValidationError, "ไม่มีสิทธิ์แก้ไขรายการนี้" unless @transaction.user_id == @user.id

      item = @transaction.item
      ActiveRecord::Base.transaction do
        item.with_lock do
          @transaction.reload
          if @transaction.undone?
            raise Errors::ValidationError.new("รายการนี้ถูกย้อนไปแล้ว", code: "already_undone")
          end

          latest_active = item.stock_transactions.active.order(id: :desc).first
          if latest_active&.id != @transaction.id
            raise Errors::ValidationError.new(
              "ย้อนได้เฉพาะรายการล่าสุดของสินค้านี้เท่านั้น",
              code: "not_latest_transaction"
            )
          end

          restored_stock = (item.current_stock - @transaction.base_qty_delta).round(2)
          if restored_stock.negative?
            raise Errors::ValidationError.new("ไม่สามารถย้อนรายการได้เพราะยอดสต็อกจะติดลบ", code: "invalid_restore")
          end

          item.update!(current_stock: restored_stock)
          @transaction.update!(undone_at: Time.current)
          Alerts::SyncLowStockTaskService.call(item)
        end
      end

      { item: item.reload, transaction: @transaction.reload }
    end
  end
end
