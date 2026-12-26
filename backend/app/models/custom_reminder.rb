# frozen_string_literal: true

class CustomReminder < ApplicationRecord
  RECURRENCES = %w[once weekly monthly yearly].freeze
  RECURRENCE_LABELS = {
    "once" => "ครั้งเดียว",
    "weekly" => "รายสัปดาห์",
    "monthly" => "รายเดือน",
    "yearly" => "รายปี"
  }.freeze

  belongs_to :user

  normalizes :title, with: ->(value) { value.to_s.strip }
  normalizes :note, with: ->(value) { value.to_s.strip.presence }

  validates :title, presence: true, length: { maximum: 160 }
  validates :note, length: { maximum: 1000 }, allow_nil: true
  validates :recurrence, presence: true, inclusion: { in: RECURRENCES }
  validates :next_due_date, presence: true
  validates :lead_days, presence: true,
    numericality: { only_integer: true, greater_than_or_equal_to: 0, less_than_or_equal_to: 30 }
  validate :weekly_lead_days_limit

  scope :active, -> { where(active: true) }
  scope :due_on, ->(date) { active.where("next_due_date - lead_days <= ?", date) }
  scope :ordered_for_list, -> { order(active: :desc, next_due_date: :asc, id: :asc) }

  def once?
    recurrence == "once"
  end

  def trigger_date
    next_due_date - lead_days.days
  end

  def due_on?(reference_date)
    active? && trigger_date <= reference_date
  end

  def recurrence_label
    RECURRENCE_LABELS.fetch(recurrence, recurrence)
  end

  def compute_next_due_date(reference_date)
    return nil if once?

    step = 1
    loop do
      candidate = step_from(next_due_date, step)
      return candidate if candidate > reference_date

      step += 1
    end
  end

  def advance_after!(reference_date)
    if once?
      update!(active: false)
    else
      update!(next_due_date: compute_next_due_date(reference_date))
    end
  end

  def as_json_payload(reference_date: nil)
    today = reference_date || Time.current.in_time_zone(user.timezone).to_date
    {
      id: id,
      title: title,
      note: note,
      recurrence: recurrence,
      next_due_date: next_due_date.iso8601,
      lead_days: lead_days,
      trigger_date: trigger_date.iso8601,
      active: active,
      is_due: due_on?(today),
      created_at: created_at.iso8601,
      updated_at: updated_at.iso8601
    }
  end

  private

  def step_from(base_date, step)
    case recurrence
    when "weekly"
      base_date + (step * 7).days
    when "monthly"
      base_date.advance(months: step)
    when "yearly"
      base_date.advance(years: step)
    end
  end

  def weekly_lead_days_limit
    return unless recurrence == "weekly" && lead_days.to_i > 6

    errors.add(:lead_days, "เตือนล่วงหน้าสำหรับรายสัปดาห์ต้องไม่เกิน 6 วัน")
  end
end
