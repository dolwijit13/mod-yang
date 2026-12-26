# frozen_string_literal: true

module Api
  module V1
    class ItemsController < ApplicationController
      before_action :set_item, only: %i[show update destroy stock_in stock_out adjust]

      def index
        scope = current_user.items.includes(:category)
        archived_mode = ActiveModel::Type::Boolean.new.cast(params[:archived])
        scope = archived_mode ? scope.archived : scope.active

        if params[:category_id] == "uncategorized"
          scope = scope.where(category_id: nil)
        elsif params[:category_id].present?
          scope = scope.where(category_id: params[:category_id].to_i)
        end

        if ActiveModel::Type::Boolean.new.cast(params[:low_stock]) && !archived_mode
          scope = scope.where("current_stock <= min_stock")
        end

        if params[:q].present?
          pattern = "%#{ActiveRecord::Base.sanitize_sql_like(params[:q].to_s.strip)}%"
          scope = scope.where("items.name ILIKE ? OR COALESCE(items.notes, '') ILIKE ?", pattern, pattern)
        end

        items = scope.ordered_for_list.map(&:as_json_payload)
        active_items = current_user.items.active

        render json: {
          items: items,
          meta: {
            total_active: active_items.count,
            low_stock_count: active_items.where("current_stock <= min_stock").count,
            out_of_stock_count: active_items.where("current_stock <= 0").count
          }
        }, status: :ok
      end

      def suggest
        query = params[:q].to_s.strip
        scope = current_user.items.includes(:category)

        if query.present?
          safe_q = ActiveRecord::Base.sanitize_sql_like(query)
          scope = scope
            .where("items.name ILIKE ?", "%#{safe_q}%")
            .order(
              Arel.sql("CASE WHEN items.archived_at IS NULL THEN 0 ELSE 1 END"),
              Arel.sql(ActiveRecord::Base.sanitize_sql_array([ "CASE WHEN items.name ILIKE ? THEN 0 ELSE 1 END", "#{safe_q}%" ])),
              Arel.sql("LOWER(items.name) ASC")
            )
        else
          scope = scope.order(
            Arel.sql("CASE WHEN items.archived_at IS NULL THEN 0 ELSE 1 END"),
            Arel.sql("items.updated_at DESC"),
            Arel.sql("LOWER(items.name) ASC")
          )
        end

        render json: { items: scope.limit(15).map(&:as_json_payload) }, status: :ok
      end

      def show
        latest_active_id = @item.stock_transactions.active.order(id: :desc).limit(1).pick(:id)
        txs = @item.stock_transactions.includes(:item, :item_brand, :item_variant).recent.limit(30).map do |tx|
          tx.as_json_payload(undoable: tx.id == latest_active_id)
        end

        render json: {
          item: @item.as_json_payload,
          transactions: txs
        }, status: :ok
      end

      def create
        raw_item = item_params
        if raw_item[:category_id].present?
          current_user.categories.find(raw_item[:category_id])
        end

        item = Stock::CreateItemService.call(
          user: current_user,
          attributes: raw_item,
          opening_stock: opening_stock_params
        )

        render json: { item: item.as_json_payload }, status: :created
      end

      def update
        attrs = item_params.to_h
        if attrs["category_id"].present?
          current_user.categories.find(attrs["category_id"])
        end

        if params[:item]&.key?(:archived)
          archived = ActiveModel::Type::Boolean.new.cast(params[:item][:archived])
          attrs["archived_at"] = archived ? (@item.archived_at || Time.current) : nil
        end

        @item.update!(attrs)
        Alerts::SyncLowStockTaskService.call(@item)
        render json: { item: @item.as_json_payload }, status: :ok
      end

      def destroy
        permanent = ActiveModel::Type::Boolean.new.cast(params[:permanent])
        if permanent && @item.archived?
          AlertTask.where(user_id: current_user.id, source_type: "low_stock", source_id: @item.id).delete_all
          @item.destroy!
          render json: { status: "deleted" }, status: :ok
        else
          @item.update!(archived_at: Time.current)
          Alerts::SyncLowStockTaskService.call(@item)
          render json: { item: @item.as_json_payload }, status: :ok
        end
      end

      def stock_in
        result = Stock::RecordStockInService.call(
          item: @item,
          user: current_user,
          params: stock_in_params
        )

        render json: mutation_payload(result), status: :created
      end

      def stock_out
        result = Stock::RecordStockOutService.call(
          item: @item,
          user: current_user,
          params: stock_out_params
        )

        render json: mutation_payload(result), status: :created
      end

      def adjust
        result = Stock::RecordAdjustService.call(
          item: @item,
          user: current_user,
          params: adjust_params
        )

        render json: mutation_payload(result), status: :created
      end

      private

      def set_item
        @item = current_user.items.includes(:category).find(params[:id])
      end

      def item_params
        params.require(:item).permit(
          :name,
          :category_id,
          :base_unit,
          :default_pack_unit,
          :default_pack_size,
          :min_stock,
          :notes
        )
      end

      def opening_stock_params
        return {} unless params[:item].is_a?(ActionController::Parameters)

        params[:item].permit(
          :initial_stock, :price_status, :total_price, :note,
          :brand_id, :brand_name, :variant_id, :variant_name
        )
      end

      def stock_in_params
        params.permit(
          :input_qty, :use_pack, :input_unit, :unit_multiplier,
          :price_status, :total_price, :note, :occurred_at,
          :brand_id, :brand_name, :variant_id, :variant_name
        )
      end

      def stock_out_params
        params.permit(:input_qty, :note, :occurred_at)
      end

      def adjust_params
        params.permit(:new_stock, :note, :occurred_at)
      end

      def mutation_payload(result)
        {
          item: result[:item].as_json_payload,
          transaction: result[:transaction].as_json_payload(undoable: true),
          pending_checklist_count: pending_checklist_count
        }
      end
    end
  end
end
