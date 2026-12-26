# frozen_string_literal: true

class Rack::Attack
  Rack::Attack.cache.store = ActiveSupport::Cache::MemoryStore.new if Rails.env.test?

  # General API throttle: 120 requests/minute per IP
  throttle("api/ip", limit: 120, period: 1.minute) do |req|
    req.ip if req.path.start_with?("/api/")
  end

  # Strict throttle on Google Sign-In endpoint: 10 requests/minute per IP
  throttle("auth_google/ip", limit: 10, period: 1.minute) do |req|
    req.ip if req.post? && req.path == "/api/v1/auth/google"
  end

  # Throttle push test endpoint: 5 requests/minute per IP
  throttle("push_test/ip", limit: 5, period: 1.minute) do |req|
    req.ip if req.post? && req.path == "/api/v1/push/test"
  end

  self.throttled_responder = lambda do |request|
    match_data = request.env["rack.attack.match_data"] || {}
    now = match_data[:epoch_time] || Time.now.to_i
    period = match_data[:period] || 60
    retry_after = (period - (now % period)).to_s

    headers = {
      "content-type" => "application/json",
      "retry-after" => retry_after,
      "cache-control" => "no-store",
      "x-content-type-options" => "nosniff"
    }
    body = [ { error: { code: "rate_limited", message: "Too many requests" } }.to_json ]

    [ 429, headers, body ]
  end
end
