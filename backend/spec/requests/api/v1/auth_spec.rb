# frozen_string_literal: true

require "rails_helper"
require "openssl"

RSpec.describe "Api::V1::Auth", type: :request do
  let(:client_id) { "test-client-id.apps.googleusercontent.com" }
  let(:allowed_email) { "owner@gmail.com" }
  let(:nonce) { "oauth-nonce-xyz" }
  let(:rsa_key) { OpenSSL::PKey::RSA.new(2048) }
  let(:jwk) { JWT::JWK.new(rsa_key, kid: "req-kid-1") }
  let(:jwks_body) { { keys: [ jwk.export ] }.to_json }

  before do
    allow(ENV).to receive(:[]).and_call_original
    allow(ENV).to receive(:[]).with("GOOGLE_CLIENT_ID").and_return(client_id)
    allow(ENV).to receive(:[]).with("ALLOWED_GOOGLE_EMAIL").and_return(allowed_email)
    Rails.cache.clear
    Rack::Attack.cache.store.clear
    stub_request(:get, Auth::GoogleIdTokenVerifier::JWKS_URL)
      .to_return(status: 200, body: jwks_body, headers: { "Content-Type" => "application/json" })
  end

  def sign_id_token(overrides = {})
    payload = {
      iss: "https://accounts.google.com",
      aud: client_id,
      sub: "owner-sub-001",
      email: allowed_email,
      email_verified: true,
      name: "Bump",
      picture: "https://lh3.googleusercontent.com/a/bump",
      nonce: nonce,
      iat: Time.now.to_i - 5,
      exp: Time.now.to_i + 300
    }.merge(overrides)

    JWT.encode(payload, rsa_key, "RS256", { kid: "req-kid-1" })
  end

  describe "SEC_01: unauthenticated access" do
    it "returns 401 on GET /api/v1/auth/me without Bearer token" do
      get "/api/v1/auth/me"

      expect(response).to have_http_status(:unauthorized)
      expect(response.headers["Cache-Control"]).to include("no-store")
      expect(response.headers["X-Content-Type-Options"]).to eq("nosniff")
      expect(response.headers["X-Frame-Options"]).to eq("DENY")
    end

    it "returns 401 on POST /api/v1/auth/logout without Bearer token" do
      post "/api/v1/auth/logout"
      expect(response).to have_http_status(:unauthorized)
    end
  end

  describe "POST /api/v1/auth/google" do
    it "signs in the whitelisted owner, stores hashed token, and returns session + profile" do
      expect {
        post "/api/v1/auth/google",
          params: { id_token: sign_id_token, nonce: nonce },
          as: :json
      }.to change(User, :count).by(1).and change(Session, :count).by(1)

      expect(response).to have_http_status(:ok)
      body = response.parsed_body
      raw_token = body["token"]
      expect(raw_token).to be_present
      expect(body["user"]["email"]).to eq(allowed_email)
      expect(Session.last.token_digest).to eq(Digest::SHA256.hexdigest(raw_token))
      expect(Session.last.token_digest).not_to eq(raw_token)
      expect(response.headers["Cache-Control"]).to include("no-store")

      # Follow-up /me works with Bearer token and bundles pending_checklist_count
      get "/api/v1/auth/me", headers: { "Authorization" => "Bearer #{raw_token}" }
      expect(response).to have_http_status(:ok)
      expect(response.parsed_body["user"]["email"]).to eq(allowed_email)
      expect(response.parsed_body["pending_checklist_count"]).to eq(0)
      expect(response.headers["Cache-Control"]).to include("no-store")

      # Logout revokes all active sessions for the user
      post "/api/v1/auth/logout", headers: { "Authorization" => "Bearer #{raw_token}" }
      expect(response).to have_http_status(:ok)

      get "/api/v1/auth/me", headers: { "Authorization" => "Bearer #{raw_token}" }
      expect(response).to have_http_status(:unauthorized)
    end

    it "SEC_09: rejects non-whitelisted email with 403 and creates zero DB rows" do
      expect {
        post "/api/v1/auth/google",
          params: { id_token: sign_id_token(email: "intruder@gmail.com", sub: "other-sub"), nonce: nonce },
          as: :json
      }.not_to change(User, :count)

      expect(Session.count).to eq(0)
      expect(response).to have_http_status(:forbidden)
    end

    it "SEC_10: rejects invalid token or wrong nonce with 401" do
      post "/api/v1/auth/google",
        params: { id_token: sign_id_token(nonce: "wrong-nonce"), nonce: nonce },
        as: :json

      expect(response).to have_http_status(:unauthorized)
      expect(User.count).to eq(0)
      expect(Session.count).to eq(0)

      post "/api/v1/auth/google",
        params: { id_token: "not-a-jwt", nonce: nonce },
        as: :json

      expect(response).to have_http_status(:unauthorized)
    end

    it "fails closed with 403 when ALLOWED_GOOGLE_EMAIL is blank" do
      allow(ENV).to receive(:[]).with("ALLOWED_GOOGLE_EMAIL").and_return("")

      post "/api/v1/auth/google",
        params: { id_token: sign_id_token, nonce: nonce },
        as: :json

      expect(response).to have_http_status(:forbidden)
      expect(User.count).to eq(0)
    end

    it "SEC_02: rate limits repeated requests with 429 Too Many Requests" do
      10.times do
        post "/api/v1/auth/google",
          params: { id_token: "bad-token", nonce: nonce },
          as: :json
        expect(response).to have_http_status(:unauthorized)
      end

      post "/api/v1/auth/google",
        params: { id_token: "bad-token", nonce: nonce },
        as: :json

      expect(response).to have_http_status(:too_many_requests)
      expect(response.headers["Retry-After"]).to be_present
      expect(response.headers["Cache-Control"]).to include("no-store")
    end
  end
end
