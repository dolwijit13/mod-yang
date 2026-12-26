# frozen_string_literal: true

FactoryBot.define do
  factory :item_brand do
    user
    item { association :item, user: user }
    sequence(:name) { |n| "ยี่ห้อ #{n}" }
  end
end
