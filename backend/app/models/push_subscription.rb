# frozen_string_literal: true

require "uri"

class PushSubscription < ApplicationRecord
  belongs_to :user
  has_many :notification_logs, dependent: :nullify

  normalizes :device_label, with: ->(value) { value.to_s.strip.presence }

  validates :endpoint, presence: true, uniqueness: true, length: { maximum: 2048 }
  validates :p256dh_key, presence: true, length: { maximum: 512 }
  validates :auth_key, presence: true, length: { maximum: 256 }
  validates :device_label, length: { maximum: 120 }, allow_nil: true
  validate :endpoint_must_be_https

  def as_json_payload
    {
      id: id,
      device_label: device_label,
      endpoint_host: endpoint_host,
      last_seen_at: last_seen_at&.iso8601,
      created_at: created_at.iso8601
    }
  end

  private

  def endpoint_host
    URI.parse(endpoint).host
  rescue URI::InvalidURIError
    nil
  end

  def endpoint_must_be_https
    return if endpoint.blank?

    uri = URI.parse(endpoint)
    unless uri.is_a?(URI::HTTPS) && uri.host.present?
      errors.add(:endpoint, "must be a valid HTTPS URL")
    end
  rescue URI::InvalidURIError
    errors.add(:endpoint, "must be a valid HTTPS URL")
  end
end
