# frozen_string_literal: true

class Item < ApplicationRecord
  belongs_to :user
  belongs_to :category, optional: true
  has_many :item_brands, dependent: :destroy
  has_many :stock_transactions, dependent: :destroy

  normalizes :name, with: ->(value) { value.to_s.strip }
  normalizes :base_unit, with: ->(value) { value.to_s.strip }
  normalizes :default_pack_unit, with: ->(value) { value.to_s.strip.presence }

  validates :name, presence: true, length: { maximum: 120 },
    uniqueness: { scope: :user_id, case_sensitive: false }
  validates :base_unit, presence: true, length: { maximum: 30 }
  validates :default_pack_unit, length: { maximum: 30 }, allow_nil: true
  validates :current_stock, presence: true, numericality: { greater_than_or_equal_to: 0 }
  validates :min_stock, presence: true, numericality: { greater_than_or_equal_to: 0 }
  validates :default_pack_size, numericality: { greater_than: 0 }, allow_nil: true
  validates :notes, length: { maximum: 2000 }, allow_nil: true

  validate :pack_fields_must_be_paired
  validate :category_must_belong_to_user

  scope :active, -> { where(archived_at: nil) }
  scope :archived, -> { where.not(archived_at: nil) }
  scope :low_stock, -> { active.where("current_stock <= min_stock") }
  scope :ordered_for_list, -> { order(Arel.sql("CASE WHEN current_stock <= 0 THEN 0 WHEN current_stock <= min_stock THEN 1 ELSE 2 END"), :name) }

  def archived?
    archived_at.present?
  end

  def out_of_stock?
    current_stock <= 0
  end

  def low_stock?
    !archived? && current_stock <= min_stock
  end

  def stock_status
    return "out" if out_of_stock?
    return "low" if current_stock <= min_stock

    "ok"
  end

  def as_json_payload
    {
      id: id,
      category_id: category_id,
      category_name: category&.name,
      name: name,
      base_unit: base_unit,
      default_pack_unit: default_pack_unit,
      default_pack_size: default_pack_size&.to_f,
      current_stock: current_stock.to_f,
      min_stock: min_stock.to_f,
      stock_status: stock_status,
      notes: notes,
      archived_at: archived_at&.iso8601,
      updated_at: updated_at.iso8601
    }
  end

  private

  def pack_fields_must_be_paired
    unit_present = default_pack_unit.present?
    size_present = default_pack_size.present?
    return if unit_present == size_present

    errors.add(:base, "Pack unit and pack size must both be provided or both be empty")
  end

  def category_must_belong_to_user
    return if category.blank? || category.user_id == user_id

    errors.add(:category, "does not belong to this user")
  end
end
