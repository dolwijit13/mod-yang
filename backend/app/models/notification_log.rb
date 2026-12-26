# frozen_string_literal: true

class NotificationLog < ApplicationRecord
  DISPATCH_KINDS = %w[daily zero_stock test].freeze
  STATUSES = %w[sent failed skipped].freeze

  belongs_to :user
  belongs_to :push_subscription, optional: true

  validates :dispatch_date, presence: true
  validates :dispatch_kind, presence: true, inclusion: { in: DISPATCH_KINDS }
  validates :task_count, presence: true, numericality: { only_integer: true, greater_than_or_equal_to: 0 }
  validates :status, presence: true, inclusion: { in: STATUSES }
  validates :sent_at, presence: true
end
