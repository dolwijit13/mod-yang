# frozen_string_literal: true

require "rails_helper"

RSpec.describe "Api::V1 Checklist, Push, Settings & Internal Dispatch", type: :request do
  let(:user) { create(:user) }
  let(:other_user) { create(:user) }
  let(:raw_token) { Session.issue_for!(user).last }
  let(:auth_headers) { { "Authorization" => "Bearer #{raw_token}" } }

  before do
    Rack::Attack.cache.store.clear
  end

  describe "SEC_05: internal cron dispatch authentication" do
    it "returns 401 when CRON_SECRET is blank or mismatched" do
      allow(ENV).to receive(:[]).and_call_original
      allow(ENV).to receive(:[]).with("CRON_SECRET").and_return("")

      post "/api/v1/internal/notifications/dispatch"
      expect(response).to have_http_status(:unauthorized)

      allow(ENV).to receive(:[]).with("CRON_SECRET").and_return("top-secret-cron")
      post "/api/v1/internal/notifications/dispatch", headers: { "X-Cron-Secret" => "wrong" }
      expect(response).to have_http_status(:unauthorized)
    end

    it "returns 200 with valid X-Cron-Secret" do
      allow(ENV).to receive(:[]).and_call_original
      allow(ENV).to receive(:[]).with("CRON_SECRET").and_return("top-secret-cron")

      post "/api/v1/internal/notifications/dispatch", headers: { "X-Cron-Secret" => "top-secret-cron" }
      expect(response).to have_http_status(:ok)
      expect(response.parsed_body).to include("users_processed" => 0)
    end
  end

  describe "Checklist actions" do
    it "returns 401 unauthenticated" do
      get "/api/v1/checklist"
      expect(response).to have_http_status(:unauthorized)
    end

    it "lists pending/snoozed tasks and supports snooze, complete with stock_in, and dismiss" do
      item = create(:item, user: user, name: "สบู่", base_unit: "ขวด", current_stock: 1, min_stock: 2)
      task = Alerts::SyncLowStockTaskService.call(item)

      get "/api/v1/checklist", headers: auth_headers
      expect(response).to have_http_status(:ok)
      expect(response.parsed_body.dig("meta", "pending_count")).to eq(1)
      expect(response.parsed_body["pending"].first["item"]["id"]).to eq(item.id)

      post "/api/v1/checklist/#{task.id}/snooze", params: { days: 3 }, headers: auth_headers, as: :json
      expect(response).to have_http_status(:ok)

      get "/api/v1/checklist", headers: auth_headers
      expect(response.parsed_body.dig("meta", "pending_count")).to eq(0)
      expect(response.parsed_body.dig("meta", "snoozed_count")).to eq(1)

      # Cross-user isolation
      other_task = create(:alert_task, user: other_user, source_id: 999)
      post "/api/v1/checklist/#{other_task.id}/dismiss", headers: auth_headers
      expect(response).to have_http_status(:not_found)

      # Complete with bundled stock_in
      post "/api/v1/checklist/#{task.id}/complete",
        params: { stock_in: { input_qty: 3, price_status: "known", total_price: 150 } },
        headers: auth_headers,
        as: :json
      expect(response).to have_http_status(:ok)
      expect(response.parsed_body.dig("task", "status")).to eq("completed")
      expect(response.parsed_body.dig("item", "current_stock")).to eq(4.0)
    end
  end

  describe "Push subscriptions & Settings" do
    it "never leaks p256dh/auth keys in subscription API responses and updates settings" do
      post "/api/v1/push/subscriptions",
        params: {
          subscription: {
            endpoint: "https://fcm.googleapis.com/fcm/send/abc",
            device_label: "Android Chrome",
            keys: { p256dh: "secret-p256dh", auth: "secret-auth" }
          }
        },
        headers: auth_headers,
        as: :json

      expect(response).to have_http_status(:created)
      expect(response.parsed_body["subscription"]).not_to have_key("p256dh_key")
      expect(response.parsed_body["subscription"]).not_to have_key("auth_key")

      patch "/api/v1/settings",
        params: { settings: { daily_notify_time: "08:30", notify_on_zero: true } },
        headers: auth_headers,
        as: :json
      expect(response).to have_http_status(:ok)
      expect(response.parsed_body.dig("user", "daily_notify_time")).to eq("08:30")
      expect(response.parsed_body.dig("user", "notify_on_zero")).to be(true)

      delete "/api/v1/push/subscriptions",
        params: { endpoint: "https://fcm.googleapis.com/fcm/send/abc" },
        headers: auth_headers,
        as: :json
      expect(response).to have_http_status(:ok)
      expect(user.push_subscriptions.count).to eq(0)
    end
  end
end
