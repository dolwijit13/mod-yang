# frozen_string_literal: true

class AlertTask < ApplicationRecord
  SOURCE_TYPES = %w[low_stock custom_reminder].freeze
  STATUSES = %w[pending completed dismissed].freeze

  belongs_to :user

  validates :source_type, presence: true, inclusion: { in: SOURCE_TYPES }
  validates :source_id, presence: true
  validates :title, presence: true, length: { maximum: 160 }
  validates :detail, length: { maximum: 500 }, allow_nil: true
  validates :status, presence: true, inclusion: { in: STATUSES }
  validates :notify_count, presence: true, numericality: { only_integer: true, greater_than_or_equal_to: 0 }

  scope :pending, -> { where(status: "pending") }
  scope :active_for_date, ->(date) { pending.where("snoozed_until IS NULL OR snoozed_until <= ?", date) }
  scope :snoozed_for_date, ->(date) { pending.where("snoozed_until > ?", date) }
  scope :ordered_for_checklist, -> { order(notify_count: :desc, created_at: :asc, id: :asc) }

  def snoozed?(reference_date = Date.current)
    status == "pending" && snoozed_until.present? && snoozed_until > reference_date
  end

  def as_json_payload(item: nil, reminder: nil, reference_date: nil)
    today = reference_date || Date.current
    {
      id: id,
      source_type: source_type,
      source_id: source_id,
      title: title,
      detail: detail,
      status: status,
      snoozed: snoozed?(today),
      snoozed_until: snoozed_until&.iso8601,
      notify_count: notify_count,
      last_notified_on: last_notified_on&.iso8601,
      resolved_at: resolved_at&.iso8601,
      created_at: created_at.iso8601,
      item: item&.as_json_payload,
      reminder: reminder&.as_json_payload(reference_date: today)
    }
  end
end
