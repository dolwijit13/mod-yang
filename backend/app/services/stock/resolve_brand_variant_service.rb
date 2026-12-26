# frozen_string_literal: true

module Stock
  class ResolveBrandVariantService
    def self.call(item:, user:, brand_id: nil, brand_name: nil, variant_id: nil, variant_name: nil)
      new(
        item: item,
        user: user,
        brand_id: brand_id,
        brand_name: brand_name,
        variant_id: variant_id,
        variant_name: variant_name
      ).call
    end

    def initialize(item:, user:, brand_id:, brand_name:, variant_id:, variant_name:)
      @item = item
      @user = user
      @brand_id = brand_id.presence
      @brand_name = brand_name.to_s.strip.presence
      @variant_id = variant_id.presence
      @variant_name = variant_name.to_s.strip.presence
    end

    def call
      brand = resolve_brand!
      if (@variant_id || @variant_name) && brand.nil?
        raise Errors::ValidationError, "กรุณาเลือกหรือระบุยี่ห้อก่อนระบุชนิด/กลิ่น"
      end

      variant = resolve_variant!(brand)
      [ brand, variant ]
    end

    private

    def resolve_brand!
      if @brand_id
        brand = @item.item_brands.find_by(id: @brand_id, user_id: @user.id)
        raise Errors::ValidationError, "ไม่พบยี่ห้อที่เลือกสำหรับรายการนี้" unless brand

        return brand
      end

      return nil unless @brand_name

      find_or_create_brand(@brand_name)
    end

    def find_or_create_brand(name)
      existing = @item.item_brands.where("LOWER(name) = ?", name.downcase).first
      return existing if existing

      @item.item_brands.create!(user: @user, name: name)
    rescue ActiveRecord::RecordNotUnique
      @item.item_brands.where("LOWER(name) = ?", name.downcase).first!
    end

    def resolve_variant!(brand)
      return nil unless brand

      if @variant_id
        variant = brand.item_variants.find_by(id: @variant_id, user_id: @user.id)
        raise Errors::ValidationError, "ไม่พบชนิด/กลิ่นที่เลือกสำหรับยี่ห้อนี้" unless variant

        return variant
      end

      return nil unless @variant_name

      find_or_create_variant(brand, @variant_name)
    end

    def find_or_create_variant(brand, name)
      existing = brand.item_variants.where("LOWER(name) = ?", name.downcase).first
      return existing if existing

      brand.item_variants.create!(user: @user, name: name)
    rescue ActiveRecord::RecordNotUnique
      brand.item_variants.where("LOWER(name) = ?", name.downcase).first!
    end
  end
end
