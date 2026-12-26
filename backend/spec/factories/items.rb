# frozen_string_literal: true

FactoryBot.define do
  factory :item do
    user
    category { association :category, user: user }
    sequence(:name) { |n| "ของใช้ #{n}" }
    base_unit { "ชิ้น" }
    current_stock { 5 }
    min_stock { 2 }
    notes { nil }
    default_pack_unit { nil }
    default_pack_size { nil }

    trait :with_pack do
      base_unit { "ม้วน" }
      default_pack_unit { "แพ็ค" }
      default_pack_size { 6 }
    end

    trait :archived do
      archived_at { Time.current }
    end
  end
end
