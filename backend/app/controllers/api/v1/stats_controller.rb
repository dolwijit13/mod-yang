# frozen_string_literal: true

module Api
  module V1
    class StatsController < ApplicationController
      def monthly
        summary = Stats::MonthlySummaryService.call(user: current_user, month: params[:month])
        render json: summary, status: :ok
      end

      def trends
        months = params[:months].presence ? params[:months].to_i : 6
        series = Stats::SpendingTrendsService.call(user: current_user, months: months)
        render json: series, status: :ok
      end

      def insights
        data = Stats::ActionableInsightsService.call(user: current_user)
        render json: data, status: :ok
      end

      def item
        target_item = current_user.items.includes(:category).find(params[:id])
        months = params[:months].presence ? params[:months].to_i : 6
        data = Stats::ItemStatsService.call(
          user: current_user,
          item: target_item,
          month: params[:month],
          months: months
        )
        render json: data, status: :ok
      end
    end
  end
end
