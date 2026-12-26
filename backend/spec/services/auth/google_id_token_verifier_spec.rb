# frozen_string_literal: true

require "rails_helper"
require "openssl"

RSpec.describe Auth::GoogleIdTokenVerifier do
  let(:client_id) { "test-client-id.apps.googleusercontent.com" }
  let(:nonce) { "secure-nonce-123" }
  let(:rsa_key) { OpenSSL::PKey::RSA.new(2048) }
  let(:jwk) { JWT::JWK.new(rsa_key, kid: "test-kid-1") }
  let(:jwks_body) { { keys: [ jwk.export ] }.to_json }

  before do
    allow(ENV).to receive(:[]).and_call_original
    allow(ENV).to receive(:[]).with("GOOGLE_CLIENT_ID").and_return(client_id)
    Rails.cache.clear
    stub_request(:get, described_class::JWKS_URL)
      .to_return(status: 200, body: jwks_body, headers: { "Content-Type" => "application/json" })
  end

  def sign_token(overrides = {}, key: rsa_key, alg: "RS256", headers: { kid: "test-kid-1" })
    payload = {
      iss: "https://accounts.google.com",
      aud: client_id,
      sub: "google-sub-owner",
      email: "owner@gmail.com",
      email_verified: true,
      name: "Owner Name",
      picture: "https://lh3.googleusercontent.com/a/photo",
      nonce: nonce,
      iat: Time.now.to_i - 10,
      exp: Time.now.to_i + 300
    }.merge(overrides)

    JWT.encode(payload, key, alg, headers)
  end

  it "verifies a valid Google ID token and returns normalized identity" do
    identity = described_class.call(id_token: sign_token({ email: "Owner@Gmail.com" }), expected_nonce: nonce)

    expect(identity.sub).to eq("google-sub-owner")
    expect(identity.email).to eq("owner@gmail.com")
    expect(identity.name).to eq("Owner Name")
    expect(identity.avatar_url).to eq("https://lh3.googleusercontent.com/a/photo")
  end

  it "rejects expired tokens" do
    token = sign_token({ exp: Time.now.to_i - 60 })
    expect {
      described_class.call(id_token: token, expected_nonce: nonce)
    }.to raise_error(described_class::VerificationError)
  end

  it "rejects wrong audience" do
    token = sign_token({ aud: "other-client-id" })
    expect {
      described_class.call(id_token: token, expected_nonce: nonce)
    }.to raise_error(described_class::VerificationError)
  end

  it "rejects wrong issuer" do
    token = sign_token({ iss: "https://evil.example.com" })
    expect {
      described_class.call(id_token: token, expected_nonce: nonce)
    }.to raise_error(described_class::VerificationError)
  end

  it "rejects unsigned 'none' algorithm tokens" do
    token = sign_token({}, key: nil, alg: "none", headers: {})
    expect {
      described_class.call(id_token: token, expected_nonce: nonce)
    }.to raise_error(described_class::VerificationError)
  end

  it "rejects mismatched nonce" do
    token = sign_token({ nonce: "wrong-nonce" })
    expect {
      described_class.call(id_token: token, expected_nonce: nonce)
    }.to raise_error(described_class::VerificationError, /Nonce mismatch/)
  end

  it "rejects unverified email" do
    token = sign_token({ email_verified: false })
    expect {
      described_class.call(id_token: token, expected_nonce: nonce)
    }.to raise_error(described_class::VerificationError, /Email not verified/)
  end

  it "fails closed when GOOGLE_CLIENT_ID is blank" do
    allow(ENV).to receive(:[]).with("GOOGLE_CLIENT_ID").and_return("")
    expect {
      described_class.call(id_token: sign_token, expected_nonce: nonce)
    }.to raise_error(described_class::VerificationError)
  end
end
