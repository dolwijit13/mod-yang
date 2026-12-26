# frozen_string_literal: true

module Api
  module V1
    class SettingsController < ApplicationController
      def update
        current_user.update!(settings_params)
        render json: { user: current_user.as_profile_json }, status: :ok
      end

      private

      def settings_params
        params.require(:settings).permit(:timezone, :daily_notify_time, :notify_on_zero)
      end
    end
  end
end
