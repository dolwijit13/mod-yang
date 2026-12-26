# frozen_string_literal: true

FactoryBot.define do
  factory :category do
    user
    sequence(:name) { |n| "หมวดหมู่ #{n}" }
    sequence(:sort_order) { |n| n }
  end
end
