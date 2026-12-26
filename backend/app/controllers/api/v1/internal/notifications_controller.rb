# frozen_string_literal: true

module Api
  module V1
    module Internal
      class NotificationsController < ApplicationController
        skip_before_action :authenticate_user!
        before_action :authenticate_cron_secret!

        def dispatch_daily
          force = ActiveModel::Type::Boolean.new.cast(params[:force])
          summary = Notifications::DispatchDailyService.call(force: force)
          render json: summary, status: :ok
        end

        private

        def authenticate_cron_secret!
          expected = ENV["CRON_SECRET"].to_s
          provided = request.headers["X-Cron-Secret"].to_s

          if expected.blank? || provided.blank? || !secure_equal?(provided, expected)
            render json: { error: { code: "unauthorized", message: "Unauthorized" } }, status: :unauthorized
          end
        end

        def secure_equal?(actual, expected)
          actual_bytes = actual.b
          expected_bytes = expected.b
          return false unless actual_bytes.bytesize == expected_bytes.bytesize

          ActiveSupport::SecurityUtils.secure_compare(actual_bytes, expected_bytes)
        end
      end
    end
  end
end
