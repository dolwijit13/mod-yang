# frozen_string_literal: true

require "faraday"
require "jwt"

module Auth
  class GoogleIdTokenVerifier
    class VerificationError < StandardError; end

    JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs"
    JWKS_CACHE_KEY = "auth/google_jwks"
    JWKS_CACHE_TTL = 1.hour
    VALID_ISSUERS = [ "https://accounts.google.com", "accounts.google.com" ].freeze
    ALLOWED_ALGORITHMS = [ "RS256" ].freeze

    VerifiedIdentity = Struct.new(:sub, :email, :name, :avatar_url, keyword_init: true)

    def self.call(id_token:, expected_nonce:)
      new.call(id_token: id_token, expected_nonce: expected_nonce)
    end

    def call(id_token:, expected_nonce:)
      client_id = ENV["GOOGLE_CLIENT_ID"].to_s.strip
      raise VerificationError, "OAuth client ID is not configured" if client_id.blank?
      raise VerificationError, "Missing ID token" if id_token.blank?
      raise VerificationError, "Missing expected nonce" if expected_nonce.blank?

      payload = decode_with_jwks(id_token, client_id, force_refresh: false)
      validate_claims!(payload, expected_nonce)

      VerifiedIdentity.new(
        sub: payload["sub"].to_s,
        email: payload["email"].to_s.strip.downcase,
        name: payload["name"].presence,
        avatar_url: payload["picture"].presence
      )
    rescue JWT::DecodeError, JWT::JWKError, Faraday::Error, JSON::ParserError => e
      raise VerificationError, "Invalid Google ID token: #{e.class}"
    end

    private

    def decode_with_jwks(id_token, client_id, force_refresh:)
      jwks = fetch_jwks(force_refresh: force_refresh)
      payload, = JWT.decode(
        id_token,
        nil,
        true,
        {
          algorithms: ALLOWED_ALGORITHMS,
          jwks: jwks,
          iss: VALID_ISSUERS,
          verify_iss: true,
          aud: client_id,
          verify_aud: true,
          verify_expiration: true,
          verify_iat: true
        }
      )
      payload
    rescue JWT::VerificationError
      raise if force_refresh

      decode_with_jwks(id_token, client_id, force_refresh: true)
    end

    def fetch_jwks(force_refresh:)
      Rails.cache.delete(JWKS_CACHE_KEY) if force_refresh

      Rails.cache.fetch(JWKS_CACHE_KEY, expires_in: JWKS_CACHE_TTL) do
        response = Faraday.new do |f|
          f.options.timeout = 5
          f.options.open_timeout = 3
        end.get(JWKS_URL)

        raise VerificationError, "Failed to fetch Google JWKS" unless response.success?

        data = JSON.parse(response.body)
        raise VerificationError, "Invalid JWKS payload" unless data.is_a?(Hash) && data["keys"].is_a?(Array)

        data
      end
    end

    def validate_claims!(payload, expected_nonce)
      raise VerificationError, "Email not verified" unless payload["email_verified"] == true
      raise VerificationError, "Missing subject claim" if payload["sub"].blank?
      raise VerificationError, "Missing email claim" if payload["email"].blank?

      token_nonce = payload["nonce"].to_s
      if token_nonce.blank? || !ActiveSupport::SecurityUtils.secure_compare(token_nonce, expected_nonce.to_s)
        raise VerificationError, "Nonce mismatch"
      end
    end
  end
end
