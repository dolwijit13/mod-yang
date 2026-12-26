# frozen_string_literal: true

module Api
  module V1
    class AuthController < ApplicationController
      skip_before_action :authenticate_user!, only: %i[google]

      def google
        id_token = params[:id_token].to_s
        nonce = params[:nonce].to_s

        result = Auth::GoogleSignInService.call(
          id_token: id_token,
          expected_nonce: nonce,
          user_agent: request.user_agent
        )

        render json: {
          token: result.raw_token,
          expires_at: result.session.expires_at.iso8601,
          user: result.user.as_profile_json
        }, status: :ok
      rescue Auth::GoogleSignInService::UnauthorizedError
        render json: { error: { code: "unauthorized", message: "Invalid Google credentials" } }, status: :unauthorized
      rescue Auth::GoogleSignInService::ForbiddenError
        render json: { error: { code: "forbidden", message: "Account is not authorized" } }, status: :forbidden
      end

      def logout
        Session.revoke_all_for!(current_user)
        render json: { status: "logged_out" }, status: :ok
      end

      def me
        today = Time.current.in_time_zone(current_user.timezone).to_date
        Alerts::SyncDueCustomRemindersService.call(user: current_user, local_today: today)
        render json: {
          user: current_user.as_profile_json,
          pending_checklist_count: pending_checklist_count
        }, status: :ok
      end
    end
  end
end
