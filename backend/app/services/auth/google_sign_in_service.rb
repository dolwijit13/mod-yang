# frozen_string_literal: true

module Auth
  class GoogleSignInService
    class UnauthorizedError < StandardError; end
    class ForbiddenError < StandardError; end

    Result = Struct.new(:user, :session, :raw_token, keyword_init: true)

    def self.call(id_token:, expected_nonce:, user_agent: nil)
      new.call(id_token: id_token, expected_nonce: expected_nonce, user_agent: user_agent)
    end

    def call(id_token:, expected_nonce:, user_agent: nil)
      identity = GoogleIdTokenVerifier.call(id_token: id_token, expected_nonce: expected_nonce)
      allowed_email = ENV["ALLOWED_GOOGLE_EMAIL"].to_s.strip.downcase
      raise ForbiddenError, "Sign-in is not permitted" if allowed_email.blank?
      raise ForbiddenError, "Account is not allowed" unless email_matches?(identity.email, allowed_email)

      user = find_or_create_owner!(identity, allowed_email)
      session, raw_token = Session.issue_for!(user, user_agent: user_agent)

      Result.new(user: user, session: session, raw_token: raw_token)
    rescue GoogleIdTokenVerifier::VerificationError => e
      raise UnauthorizedError, e.message
    end

    private

    def find_or_create_owner!(identity, allowed_email)
      existing = User.find_by(google_sub: identity.sub)
      if existing
        raise ForbiddenError, "Account is not allowed" unless email_matches?(existing.email.downcase, allowed_email)

        existing.update!(name: identity.name, avatar_url: identity.avatar_url)
        return existing
      end

      if User.exists?([ "LOWER(email) = ?", identity.email ])
        raise ForbiddenError, "Account conflict"
      end

      user = User.create!(
        email: identity.email,
        google_sub: identity.sub,
        name: identity.name,
        avatar_url: identity.avatar_url
      )
      Categories::SeedDefaultsService.call(user)
      user
    end

    def email_matches?(actual, expected)
      actual_bytes = actual.to_s.b
      expected_bytes = expected.to_s.b
      return false unless actual_bytes.bytesize == expected_bytes.bytesize

      ActiveSupport::SecurityUtils.secure_compare(actual_bytes, expected_bytes)
    end
  end
end
