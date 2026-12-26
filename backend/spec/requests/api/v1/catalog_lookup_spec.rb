# frozen_string_literal: true

require "rails_helper"

RSpec.describe "Api::V1 Cascading Catalog Lookups", type: :request do
  let(:user) { create(:user) }
  let(:other_user) { create(:user) }
  let(:raw_token) { Session.issue_for!(user).last }
  let(:auth_headers) { { "Authorization" => "Bearer #{raw_token}" } }

  it "returns 401 without authentication" do
    get "/api/v1/items/suggest"
    expect(response).to have_http_status(:unauthorized)

    item = create(:item, user: user)
    get "/api/v1/items/#{item.id}/brands"
    expect(response).to have_http_status(:unauthorized)

    brand = create(:item_brand, user: user, item: item)
    get "/api/v1/item_brands/#{brand.id}/variants"
    expect(response).to have_http_status(:unauthorized)
  end

  it "supports 3-level cascading search and pooled stock-in with brand/variant memory" do
    detergent = create(:item, user: user, name: "น้ำยาซักผ้า", base_unit: "ถุง", current_stock: 0, min_stock: 1)
    soap = create(:item, user: user, name: "สบู่เหลว", base_unit: "ขวด", current_stock: 1, min_stock: 1)

    soap_brand = create(:item_brand, user: user, item: soap, name: "Dettol")
    create(:item_variant, user: user, item_brand: soap_brand, name: "Original")

    # 1. Suggest items by prefix (LIKE/SQLi safe)
    get "/api/v1/items/suggest", params: { q: "น้ำย" }, headers: auth_headers
    expect(response).to have_http_status(:ok)
    expect(response.parsed_body["items"].pluck("id")).to eq([ detergent.id ])

    get "/api/v1/items/suggest", params: { q: "' OR 1=1 --" }, headers: auth_headers
    expect(response.parsed_body["items"]).to be_empty

    # 2. Stock-In detergent with new brand & variant -> saves both to DB
    post "/api/v1/items/#{detergent.id}/stock_in",
      params: {
        input_qty: 2,
        price_status: "known",
        total_price: 198,
        brand_name: "Fineline",
        variant_name: "สีชมพู"
      },
      headers: auth_headers,
      as: :json
    expect(response).to have_http_status(:created)
    tx1 = response.parsed_body["transaction"]
    expect(tx1["brand_name"]).to eq("Fineline")
    expect(tx1["variant_name"]).to eq("สีชมพู")
    brand_id = tx1["item_brand_id"]

    # 3. Stock-In detergent with different brand -> pools stock at item level (2 + 1 = 3)
    post "/api/v1/items/#{detergent.id}/stock_in",
      params: {
        input_qty: 1,
        price_status: "unknown",
        brand_name: "Attack 3D",
        variant_name: "Clean Action"
      },
      headers: auth_headers,
      as: :json
    expect(response).to have_http_status(:created)
    expect(response.parsed_body.dig("item", "current_stock")).to eq(3.0)

    # 4. Rejects variant without brand
    post "/api/v1/items/#{detergent.id}/stock_in",
      params: { input_qty: 1, price_status: "unknown", variant_name: "สีม่วง" },
      headers: auth_headers,
      as: :json
    expect(response).to have_http_status(:unprocessable_content)

    # 5. Query brands strictly under detergent (Dettol from soap must NOT appear)
    get "/api/v1/items/#{detergent.id}/brands", headers: auth_headers
    expect(response).to have_http_status(:ok)
    expect(response.parsed_body["brands"].pluck("name")).to contain_exactly("Attack 3D", "Fineline")

    get "/api/v1/items/#{detergent.id}/brands", params: { q: "fi" }, headers: auth_headers
    expect(response.parsed_body["brands"].pluck("name")).to eq([ "Fineline" ])

    # 6. Query variants strictly under Fineline (Clean Action from Attack 3D must NOT appear)
    get "/api/v1/item_brands/#{brand_id}/variants", headers: auth_headers
    expect(response).to have_http_status(:ok)
    expect(response.parsed_body["variants"].pluck("name")).to eq([ "สีชมพู" ])

    # 7. Item detail ledger returns brand_name & variant_name
    get "/api/v1/items/#{detergent.id}", headers: auth_headers
    expect(response.parsed_body["transactions"].pluck("brand_name")).to contain_exactly("Attack 3D", "Fineline")

    # 8. Cross-user isolation
    other_item = create(:item, user: other_user, name: "Secret")
    other_brand = create(:item_brand, user: other_user, item: other_item, name: "SecretBrand")
    get "/api/v1/items/#{other_item.id}/brands", headers: auth_headers
    expect(response).to have_http_status(:not_found)
    get "/api/v1/item_brands/#{other_brand.id}/variants", headers: auth_headers
    expect(response).to have_http_status(:not_found)
  end
end
