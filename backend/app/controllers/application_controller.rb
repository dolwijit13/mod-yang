# frozen_string_literal: true

class ApplicationController < ActionController::API
  before_action :set_security_headers
  before_action :authenticate_user!

  rescue_from ActiveRecord::RecordNotFound do
    render json: { error: { code: "not_found", message: "Resource not found" } }, status: :not_found
  end

  rescue_from ActionController::ParameterMissing do
    render json: { error: { code: "bad_request", message: "Missing required parameter" } }, status: :bad_request
  end

  rescue_from Stock::Errors::ValidationError do |err|
    render json: { error: { code: err.code, message: err.message } }, status: :unprocessable_content
  end

  rescue_from ActiveRecord::RecordInvalid do |err|
    render json: {
      error: {
        code: "validation_error",
        message: err.record.errors.full_messages.first || "Invalid input"
      }
    }, status: :unprocessable_content
  end

  private

  attr_reader :current_user, :current_session

  def set_security_headers
    response.set_header("Cache-Control", "no-store")
    response.set_header("Pragma", "no-cache")
    response.set_header("X-Content-Type-Options", "nosniff")
    response.set_header("X-Frame-Options", "DENY")
  end

  def authenticate_user!
    raw_token = extract_bearer_token
    session = Session.authenticate(raw_token)
    unless session
      render json: { error: { code: "unauthorized", message: "Authentication required" } }, status: :unauthorized
      return
    end

    @current_session = session
    @current_user = session.user
  end

  def extract_bearer_token
    header = request.authorization.to_s
    scheme, token = header.split(" ", 2)
    return nil unless scheme&.casecmp("Bearer")&.zero? && token.present?

    token.strip
  end

  def pending_checklist_count
    today = Time.current.in_time_zone(current_user.timezone).to_date
    current_user.alert_tasks.active_for_date(today).count
  end
end
