# frozen_string_literal: true

module Api
  module V1
    class ItemBrandsController < ApplicationController
      def index
        item = current_user.items.find(params[:item_id])
        scope = item.item_brands.ordered

        if params[:q].present?
          safe_q = ActiveRecord::Base.sanitize_sql_like(params[:q].to_s.strip)
          scope = scope.where("item_brands.name ILIKE ?", "%#{safe_q}%")
        end

        render json: { brands: scope.limit(20).map(&:as_json_payload) }, status: :ok
      end
    end
  end
end
