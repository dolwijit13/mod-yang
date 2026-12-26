# frozen_string_literal: true

class ItemBrand < ApplicationRecord
  belongs_to :user
  belongs_to :item
  has_many :item_variants, dependent: :destroy
  has_many :stock_transactions, dependent: :nullify

  normalizes :name, with: ->(value) { value.to_s.strip }

  validates :name, presence: true, length: { maximum: 80 },
    uniqueness: { scope: :item_id, case_sensitive: false }
  validate :item_must_belong_to_user

  scope :ordered, -> { order(Arel.sql("LOWER(name) ASC"), id: :asc) }

  def as_json_payload
    {
      id: id,
      item_id: item_id,
      name: name
    }
  end

  private

  def item_must_belong_to_user
    return if item.blank? || item.user_id == user_id

    errors.add(:item, "does not belong to this user")
  end
end
