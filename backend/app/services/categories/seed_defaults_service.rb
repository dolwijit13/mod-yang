# frozen_string_literal: true

module Categories
  class SeedDefaultsService
    DEFAULT_NAMES = [ "ห้องน้ำ", "ครัว", "ซักล้าง", "ของใช้ทั่วไป", "ยาและสุขภาพ" ].freeze

    def self.call(user)
      return unless user.categories.none?

      DEFAULT_NAMES.each_with_index do |name, idx|
        user.categories.create!(name: name, sort_order: idx + 1)
      end
    end
  end
end
