# frozen_string_literal: true

class ItemVariant < ApplicationRecord
  belongs_to :user
  belongs_to :item_brand
  has_many :stock_transactions, dependent: :nullify

  normalizes :name, with: ->(value) { value.to_s.strip }

  validates :name, presence: true, length: { maximum: 80 },
    uniqueness: { scope: :item_brand_id, case_sensitive: false }
  validate :brand_must_belong_to_user

  scope :ordered, -> { order(Arel.sql("LOWER(name) ASC"), id: :asc) }

  def as_json_payload
    {
      id: id,
      item_brand_id: item_brand_id,
      name: name
    }
  end

  private

  def brand_must_belong_to_user
    return if item_brand.blank? || item_brand.user_id == user_id

    errors.add(:item_brand, "does not belong to this user")
  end
end
