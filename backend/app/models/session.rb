# frozen_string_literal: true

require "digest"
require "securerandom"

class Session < ApplicationRecord
  SLIDING_TTL = 30.days
  ABSOLUTE_TTL = 90.days
  TOUCH_INTERVAL = 1.hour

  belongs_to :user

  validates :token_digest, presence: true, uniqueness: true
  validates :expires_at, presence: true
  validates :absolute_expires_at, presence: true

  scope :active, lambda {
    now = Time.current
    where(revoked_at: nil)
      .where("expires_at > ?", now)
      .where("absolute_expires_at > ?", now)
  }

  def self.digest(raw_token)
    Digest::SHA256.hexdigest(raw_token.to_s)
  end

  def self.issue_for!(user, user_agent: nil)
    now = Time.current
    raw_token = SecureRandom.urlsafe_base64(32)
    session = create!(
      user: user,
      token_digest: digest(raw_token),
      expires_at: now + SLIDING_TTL,
      absolute_expires_at: now + ABSOLUTE_TTL,
      last_used_at: now,
      user_agent: user_agent.to_s.slice(0, 500)
    )

    [ session, raw_token ]
  end

  def self.authenticate(raw_token)
    return nil if raw_token.blank?

    session = active.includes(:user).find_by(token_digest: digest(raw_token))
    return nil unless session

    session.touch_sliding_window!
    session
  end

  def self.revoke_all_for!(user)
    where(user: user, revoked_at: nil).update_all(revoked_at: Time.current, updated_at: Time.current)
  end

  def touch_sliding_window!
    now = Time.current
    return if last_used_at.present? && last_used_at > now - TOUCH_INTERVAL

    new_expiry = [ now + SLIDING_TTL, absolute_expires_at ].min
    update!(last_used_at: now, expires_at: new_expiry)
  end
end
