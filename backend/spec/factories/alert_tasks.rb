# frozen_string_literal: true

FactoryBot.define do
  factory :alert_task do
    user
    source_type { "low_stock" }
    sequence(:source_id) { |n| n }
    title { "ซื้อ ทิชชู่" }
    detail { "เหลือ 1 ม้วน (เตือนเมื่อ ≤ 2)" }
    status { "pending" }
    notify_count { 0 }
  end
end
