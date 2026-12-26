# frozen_string_literal: true

class User < ApplicationRecord
  DAILY_NOTIFY_TIME_FORMAT = /\A([01]\d|2[0-3]):[0-5]\d\z/

  has_many :sessions, dependent: :destroy
  has_many :categories, dependent: :destroy
  has_many :items, dependent: :destroy
  has_many :item_brands, dependent: :destroy
  has_many :item_variants, dependent: :destroy
  has_many :stock_transactions, dependent: :destroy
  has_many :alert_tasks, dependent: :destroy
  has_many :custom_reminders, dependent: :destroy
  has_many :push_subscriptions, dependent: :destroy
  has_many :notification_logs, dependent: :destroy

  normalizes :email, with: ->(email) { email.to_s.strip.downcase }

  validates :email, presence: true, uniqueness: { case_sensitive: false },
    format: { with: URI::MailTo::EMAIL_REGEXP }
  validates :google_sub, presence: true, uniqueness: true
  validates :daily_notify_time, presence: true, format: { with: DAILY_NOTIFY_TIME_FORMAT }
  validates :timezone, presence: true
  validate :timezone_must_be_valid_iana

  def as_profile_json
    {
      id: id,
      email: email,
      name: name,
      avatar_url: avatar_url,
      timezone: timezone,
      daily_notify_time: daily_notify_time,
      notify_on_zero: notify_on_zero
    }
  end

  private

  def timezone_must_be_valid_iana
    return if timezone.blank?

    TZInfo::Timezone.get(timezone)
  rescue TZInfo::InvalidTimezoneIdentifier
    errors.add(:timezone, "is not a valid IANA timezone")
  end
end
