# frozen_string_literal: true

FactoryBot.define do
  factory :stock_transaction do
    user
    item { association :item, user: user }
    tx_type { "in" }
    input_qty { 1 }
    input_unit { item.base_unit }
    unit_multiplier { 1 }
    base_qty_delta { 1 }
    stock_after { item.current_stock }
    price_status { "known" }
    total_price { 50 }
    unit_price { 50 }
    occurred_at { Time.current }
  end
end
