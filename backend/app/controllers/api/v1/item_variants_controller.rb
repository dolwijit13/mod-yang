# frozen_string_literal: true

module Api
  module V1
    class ItemVariantsController < ApplicationController
      def index
        brand = current_user.item_brands.find(params[:id])
        scope = brand.item_variants.ordered

        if params[:q].present?
          safe_q = ActiveRecord::Base.sanitize_sql_like(params[:q].to_s.strip)
          scope = scope.where("item_variants.name ILIKE ?", "%#{safe_q}%")
        end

        render json: { variants: scope.limit(20).map(&:as_json_payload) }, status: :ok
      end
    end
  end
end
