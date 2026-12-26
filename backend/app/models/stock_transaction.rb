# frozen_string_literal: true

class StockTransaction < ApplicationRecord
  TX_TYPES = %w[in out adjust].freeze
  PRICE_STATUSES = %w[known unknown free not_applicable].freeze

  belongs_to :user
  belongs_to :item
  belongs_to :item_brand, optional: true
  belongs_to :item_variant, optional: true

  normalizes :input_unit, with: ->(value) { value.to_s.strip }
  normalizes :note, with: ->(value) { value.to_s.strip.presence }

  validates :tx_type, presence: true, inclusion: { in: TX_TYPES }
  validates :input_qty, presence: true, numericality: { greater_than_or_equal_to: 0 }
  validates :input_unit, presence: true, length: { maximum: 30 }
  validates :unit_multiplier, presence: true, numericality: { greater_than: 0 }
  validates :base_qty_delta, presence: true, numericality: true
  validates :stock_after, presence: true, numericality: { greater_than_or_equal_to: 0 }
  validates :price_status, presence: true, inclusion: { in: PRICE_STATUSES }
  validates :note, length: { maximum: 1000 }, allow_nil: true
  validates :occurred_at, presence: true

  validate :price_fields_match_status
  validate :brand_and_variant_consistency

  scope :active, -> { where(undone_at: nil) }
  scope :recent, -> { order(occurred_at: :desc, id: :desc) }

  def undone?
    undone_at.present?
  end

  def as_json_payload(undoable: false)
    {
      id: id,
      item_id: item_id,
      item_name: item.name,
      base_unit: item.base_unit,
      item_brand_id: item_brand_id,
      brand_name: item_brand&.name,
      item_variant_id: item_variant_id,
      variant_name: item_variant&.name,
      tx_type: tx_type,
      input_qty: input_qty.to_f,
      input_unit: input_unit,
      unit_multiplier: unit_multiplier.to_f,
      base_qty_delta: base_qty_delta.to_f,
      stock_after: stock_after.to_f,
      price_status: price_status,
      total_price: total_price&.to_f,
      unit_price: unit_price&.to_f,
      note: note,
      occurred_at: occurred_at.iso8601,
      undone_at: undone_at&.iso8601,
      undoable: undoable,
      created_at: created_at.iso8601
    }
  end

  private

  def price_fields_match_status
    case price_status
    when "known"
      if total_price.nil? || total_price.negative?
        errors.add(:total_price, "must be present and non-negative when price_status is known")
      end
    when "unknown"
      if total_price.present? || unit_price.present?
        errors.add(:base, "Price fields must be blank when price_status is unknown")
      end
    when "free"
      unless total_price&.zero?
        errors.add(:total_price, "must be 0 when price_status is free")
      end
    end
  end

  def brand_and_variant_consistency
    if item_brand.present? && (item_brand.item_id != item_id || item_brand.user_id != user_id)
      errors.add(:item_brand, "does not belong to this item")
    end

    if item_variant.present?
      if item_brand_id.blank?
        errors.add(:item_variant, "requires a brand")
      elsif item_variant.item_brand_id != item_brand_id || item_variant.user_id != user_id
        errors.add(:item_variant, "does not belong to this brand")
      end
    end
  end
end
