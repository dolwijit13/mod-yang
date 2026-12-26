# frozen_string_literal: true

class Category < ApplicationRecord
  belongs_to :user
  has_many :items, dependent: :nullify

  normalizes :name, with: ->(value) { value.to_s.strip }

  validates :name, presence: true, length: { maximum: 60 },
    uniqueness: { scope: :user_id, case_sensitive: false }
  validates :sort_order, presence: true,
    numericality: { only_integer: true, greater_than_or_equal_to: 0 }

  scope :ordered, -> { order(sort_order: :asc, id: :asc) }

  def as_json_payload(items_count: nil)
    payload = {
      id: id,
      name: name,
      sort_order: sort_order
    }
    payload[:items_count] = items_count unless items_count.nil?
    payload
  end
end
