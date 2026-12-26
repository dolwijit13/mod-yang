# frozen_string_literal: true

require "rails_helper"

RSpec.describe Stats::ActionableInsightsService do
  let(:user) { create(:user, timezone: "Asia/Bangkok") }

  it "computes burn rate predictions and unit price changes with brand/variant" do
    now = Time.utc(2026, 12, 26, 12, 0, 0)
    item = create(:item, user: user, name: "น้ำยาซักผ้า", base_unit: "ถุง", current_stock: 4, created_at: now - 20.days)
    brand = create(:item_brand, user: user, item: item, name: "Fineline")
    variant = create(:item_variant, user: user, item_brand: brand, name: "สีชมพู")

    # Consumed 10 units over 20 days -> burn rate 0.5/day -> 8 days remaining for 4 units
    create(:stock_transaction,
      user: user, item: item, tx_type: "out", price_status: "not_applicable",
      input_qty: 10, base_qty_delta: -10, total_price: nil, unit_price: nil,
      occurred_at: now - 5.days)

    # Price increased from 80 -> 100 (+25%)
    create(:stock_transaction,
      user: user, item: item, tx_type: "in", price_status: "known",
      input_qty: 1, base_qty_delta: 1, total_price: 80, unit_price: 80,
      occurred_at: now - 15.days)
    create(:stock_transaction,
      user: user, item: item, item_brand: brand, item_variant: variant,
      tx_type: "in", price_status: "known",
      input_qty: 1, base_qty_delta: 1, total_price: 100, unit_price: 100,
      occurred_at: now - 2.days)

    insights = described_class.call(user: user, now: now)

    prediction = insights[:runout_predictions].first
    expect(prediction[:item_id]).to eq(item.id)
    expect(prediction[:daily_burn_rate]).to eq(0.5)
    expect(prediction[:estimated_days_remaining]).to eq(8)

    change = insights[:price_changes].first
    expect(change[:previous_unit_price]).to eq(80.0)
    expect(change[:latest_unit_price]).to eq(100.0)
    expect(change[:delta_percent]).to eq(25.0)
    expect(change[:latest_brand_name]).to eq("Fineline")
    expect(change[:latest_variant_name]).to eq("สีชมพู")
  end
end
