# frozen_string_literal: true

require "rails_helper"

RSpec.describe "Api::V1::Stats", type: :request do
  let(:user) { create(:user) }
  let(:other_user) { create(:user) }
  let(:raw_token) { Session.issue_for!(user).last }
  let(:auth_headers) { { "Authorization" => "Bearer #{raw_token}" } }

  it "returns 401 unauthenticated with Cache-Control: no-store" do
    get "/api/v1/stats/monthly"
    expect(response).to have_http_status(:unauthorized)
    expect(response.headers["Cache-Control"]).to include("no-store")

    get "/api/v1/stats/trends"
    expect(response).to have_http_status(:unauthorized)

    get "/api/v1/stats/insights"
    expect(response).to have_http_status(:unauthorized)

    get "/api/v1/stats/items/1"
    expect(response).to have_http_status(:unauthorized)
    expect(response.headers["Cache-Control"]).to include("no-store")
  end

  it "returns isolated user stats and rejects invalid months with 422" do
    other_item = create(:item, user: other_user)
    create(:stock_transaction,
      user: other_user, item: other_item, tx_type: "in", price_status: "known",
      total_price: 500, unit_price: 500, occurred_at: Time.current)

    get "/api/v1/stats/monthly", headers: auth_headers
    expect(response).to have_http_status(:ok)
    expect(response.parsed_body["total_spend"]).to eq(0.0)

    get "/api/v1/stats/monthly", params: { month: "bad" }, headers: auth_headers
    expect(response).to have_http_status(:unprocessable_content)

    get "/api/v1/stats/trends", headers: auth_headers
    expect(response).to have_http_status(:ok)
    expect(response.parsed_body["months"].size).to eq(6)

    get "/api/v1/stats/insights", headers: auth_headers
    expect(response).to have_http_status(:ok)
    expect(response.parsed_body).to have_key("runout_predictions")
    expect(response.parsed_body).to have_key("price_changes")

    # IDOR check: cannot read another user's item stats
    get "/api/v1/stats/items/#{other_item.id}", headers: auth_headers
    expect(response).to have_http_status(:not_found)

    archived_item = create(:item, user: user, name: "ทิชชู่เก่า", archived_at: Time.current)
    create(:stock_transaction,
      user: user, item: archived_item, tx_type: "in", price_status: "known",
      input_qty: 2, base_qty_delta: 2, total_price: 120, unit_price: 60, occurred_at: Time.current)

    get "/api/v1/stats/items/#{archived_item.id}", params: { month: "bad" }, headers: auth_headers
    expect(response).to have_http_status(:unprocessable_content)

    get "/api/v1/stats/items/#{archived_item.id}", headers: auth_headers
    expect(response).to have_http_status(:ok)
    expect(response.parsed_body.dig("item", "name")).to eq("ทิชชู่เก่า")
    expect(response.parsed_body.dig("item", "archived")).to eq(true)
    expect(response.parsed_body.dig("month_summary", "total_spend")).to eq(120.0)
    expect(response.parsed_body["trends"].size).to eq(6)
  end
end
