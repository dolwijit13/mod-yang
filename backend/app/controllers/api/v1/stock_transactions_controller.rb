# frozen_string_literal: true

module Api
  module V1
    class StockTransactionsController < ApplicationController
      def index
        scope = current_user.stock_transactions.includes(:item, :item_brand, :item_variant)
        scope = scope.where(item_id: params[:item_id].to_i) if params[:item_id].present?
        if params[:tx_type].present? && StockTransaction::TX_TYPES.include?(params[:tx_type].to_s)
          scope = scope.where(tx_type: params[:tx_type].to_s)
        end
        unless ActiveModel::Type::Boolean.new.cast(params[:include_undone])
          scope = scope.active
        end

        limit = [ params.fetch(:limit, 50).to_i, 100 ].min
        limit = 50 if limit <= 0

        records = scope.recent.limit(limit)
        item_ids = records.map(&:item_id).uniq
        latest_by_item = current_user.stock_transactions.active
          .where(item_id: item_ids)
          .group(:item_id)
          .maximum(:id)

        payload = records.map do |tx|
          tx.as_json_payload(undoable: tx.undone_at.nil? && latest_by_item[tx.item_id] == tx.id)
        end

        render json: { transactions: payload }, status: :ok
      end

      def undo
        tx = current_user.stock_transactions.includes(:item).find(params[:id])
        result = Stock::UndoTransactionService.call(transaction: tx, user: current_user)

        render json: {
          item: result[:item].as_json_payload,
          transaction: result[:transaction].as_json_payload(undoable: false),
          pending_checklist_count: pending_checklist_count
        }, status: :ok
      end
    end
  end
end
