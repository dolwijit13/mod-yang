# frozen_string_literal: true

module Api
  module V1
    class CategoriesController < ApplicationController
      before_action :set_category, only: %i[update destroy]

      def index
        counts = current_user.items.active.group(:category_id).count
        categories = current_user.categories.ordered.map do |category|
          category.as_json_payload(items_count: counts[category.id] || 0)
        end

        render json: { categories: categories }, status: :ok
      end

      def create
        next_sort = (current_user.categories.maximum(:sort_order) || 0) + 1
        category = current_user.categories.create!(
          name: category_params[:name],
          sort_order: category_params[:sort_order].presence || next_sort
        )

        render json: { category: category.as_json_payload(items_count: 0) }, status: :created
      end

      def update
        @category.update!(category_params)
        items_count = current_user.items.active.where(category_id: @category.id).count
        render json: { category: @category.as_json_payload(items_count: items_count) }, status: :ok
      end

      def destroy
        @category.destroy!
        render json: { status: "deleted" }, status: :ok
      end

      private

      def set_category
        @category = current_user.categories.find(params[:id])
      end

      def category_params
        params.require(:category).permit(:name, :sort_order)
      end
    end
  end
end
