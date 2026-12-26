# frozen_string_literal: true

FactoryBot.define do
  factory :item_variant do
    user
    item_brand { association :item_brand, user: user }
    sequence(:name) { |n| "กลิ่น #{n}" }
  end
end
