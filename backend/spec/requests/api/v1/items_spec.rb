# frozen_string_literal: true

require "rails_helper"

RSpec.describe "Api::V1::Items & StockTransactions", type: :request do
  let(:user) { create(:user) }
  let(:other_user) { create(:user) }
  let(:raw_token) { Session.issue_for!(user).last }
  let(:auth_headers) { { "Authorization" => "Bearer #{raw_token}" } }

  it "returns 401 on protected inventory endpoints" do
    get "/api/v1/items"
    expect(response).to have_http_status(:unauthorized)

    get "/api/v1/stock_transactions"
    expect(response).to have_http_status(:unauthorized)
  end

  it "creates an item with opening stock ledger entry and filters safely" do
    cat = create(:category, user: user, name: "ห้องน้ำ")

    post "/api/v1/items",
      params: {
        item: {
          name: "ทิชชู่ 100%",
          category_id: cat.id,
          base_unit: "ม้วน",
          default_pack_unit: "แพ็ค",
          default_pack_size: 6,
          min_stock: 4,
          initial_stock: 2,
          price_status: "unknown"
        }
      },
      headers: auth_headers,
      as: :json

    expect(response).to have_http_status(:created)
    item_id = response.parsed_body.dig("item", "id")
    expect(response.parsed_body.dig("item", "current_stock")).to eq(2.0)
    expect(response.parsed_body.dig("item", "stock_status")).to eq("low")

    # LIKE wildcard & SQLi payload are safely parameterized
    get "/api/v1/items", params: { q: "100%" }, headers: auth_headers
    expect(response).to have_http_status(:ok)
    expect(response.parsed_body["items"].size).to eq(1)

    get "/api/v1/items", params: { q: "' OR 1=1 --" }, headers: auth_headers
    expect(response).to have_http_status(:ok)
    expect(response.parsed_body["items"]).to be_empty

    get "/api/v1/items", params: { low_stock: "true" }, headers: auth_headers
    expect(response.parsed_body["meta"]).to include("total_active" => 1, "low_stock_count" => 1)

    # Stock-In pack conversion -> stock becomes 2 + 6 = 8
    post "/api/v1/items/#{item_id}/stock_in",
      params: { input_qty: 1, use_pack: true, price_status: "known", total_price: 90 },
      headers: auth_headers,
      as: :json
    expect(response).to have_http_status(:created)
    expect(response.parsed_body.dig("item", "current_stock")).to eq(8.0)
    expect(response.parsed_body.dig("transaction", "unit_price")).to eq(15.0)

    # One-Tap -1 -> stock becomes 7
    post "/api/v1/items/#{item_id}/stock_out", headers: auth_headers, as: :json
    expect(response).to have_http_status(:created)
    out_tx_id = response.parsed_body.dig("transaction", "id")
    expect(response.parsed_body.dig("item", "current_stock")).to eq(7.0)

    # Undo -> stock returns to 8
    post "/api/v1/stock_transactions/#{out_tx_id}/undo", headers: auth_headers, as: :json
    expect(response).to have_http_status(:ok)
    expect(response.parsed_body.dig("item", "current_stock")).to eq(8.0)

    # Adjust -> stock becomes 10
    post "/api/v1/items/#{item_id}/adjust", params: { new_stock: 10 }, headers: auth_headers, as: :json
    expect(response).to have_http_status(:created)
    expect(response.parsed_body.dig("item", "current_stock")).to eq(10.0)

    # Cannot update current_stock directly via PATCH
    patch "/api/v1/items/#{item_id}", params: { item: { current_stock: 999, name: "ทิชชู่" } }, headers: auth_headers, as: :json
    expect(response).to have_http_status(:ok)
    expect(response.parsed_body.dig("item", "current_stock")).to eq(10.0)
    expect(response.parsed_body.dig("item", "name")).to eq("ทิชชู่")

    # Archive & restore
    delete "/api/v1/items/#{item_id}", headers: auth_headers
    expect(response).to have_http_status(:ok)
    expect(response.parsed_body.dig("item", "archived_at")).to be_present

    # Ownership isolation
    other_item = create(:item, user: other_user)
    get "/api/v1/items/#{other_item.id}", headers: auth_headers
    expect(response).to have_http_status(:not_found)
  end

  it "seeds default categories on first Google owner sign-in" do
    rsa_key = OpenSSL::PKey::RSA.new(2048)
    jwk = JWT::JWK.new(rsa_key, kid: "seed-kid")
    allow(ENV).to receive(:[]).and_call_original
    allow(ENV).to receive(:[]).with("GOOGLE_CLIENT_ID").and_return("seed-client-id")
    allow(ENV).to receive(:[]).with("ALLOWED_GOOGLE_EMAIL").and_return("newowner@gmail.com")
    Rails.cache.clear
    stub_request(:get, Auth::GoogleIdTokenVerifier::JWKS_URL)
      .to_return(status: 200, body: { keys: [ jwk.export ] }.to_json, headers: { "Content-Type" => "application/json" })

    token = JWT.encode(
      {
        iss: "https://accounts.google.com",
        aud: "seed-client-id",
        sub: "new-sub-999",
        email: "newowner@gmail.com",
        email_verified: true,
        nonce: "seed-nonce",
        iat: Time.now.to_i - 5,
        exp: Time.now.to_i + 300
      },
      rsa_key,
      "RS256",
      { kid: "seed-kid" }
    )

    result = Auth::GoogleSignInService.call(id_token: token, expected_nonce: "seed-nonce")
    expect(result.user.categories.pluck(:name)).to eq(Categories::SeedDefaultsService::DEFAULT_NAMES)
  end
end
