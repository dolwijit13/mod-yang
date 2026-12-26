# frozen_string_literal: true

require "rails_helper"

RSpec.describe "Api::V1::Categories", type: :request do
  let(:user) { create(:user) }
  let(:other_user) { create(:user) }
  let(:raw_token) { Session.issue_for!(user).last }
  let(:auth_headers) { { "Authorization" => "Bearer #{raw_token}" } }

  it "returns 401 without auth" do
    get "/api/v1/categories"
    expect(response).to have_http_status(:unauthorized)
    expect(response.headers["Cache-Control"]).to include("no-store")
  end

  it "supports full CRUD scoped to current user" do
    post "/api/v1/categories", params: { category: { name: "ห้องน้ำ" } }, headers: auth_headers, as: :json
    expect(response).to have_http_status(:created)
    cat_id = response.parsed_body.dig("category", "id")

    create(:item, user: user, category_id: cat_id)

    get "/api/v1/categories", headers: auth_headers
    expect(response).to have_http_status(:ok)
    expect(response.parsed_body["categories"].first).to include("name" => "ห้องน้ำ", "items_count" => 1)

    patch "/api/v1/categories/#{cat_id}", params: { category: { name: "อาบน้ำ" } }, headers: auth_headers, as: :json
    expect(response).to have_http_status(:ok)
    expect(response.parsed_body.dig("category", "name")).to eq("อาบน้ำ")

    # Cross-user isolation
    other_cat = create(:category, user: other_user, name: "Secret")
    patch "/api/v1/categories/#{other_cat.id}", params: { category: { name: "Hacked" } }, headers: auth_headers, as: :json
    expect(response).to have_http_status(:not_found)

    delete "/api/v1/categories/#{cat_id}", headers: auth_headers
    expect(response).to have_http_status(:ok)
  end
end
