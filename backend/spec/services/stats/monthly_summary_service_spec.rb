# frozen_string_literal: true

require "rails_helper"

RSpec.describe Stats::MonthlySummaryService do
  let(:user) { create(:user, timezone: "Asia/Bangkok") }

  it "TC_11: respects Asia/Bangkok month boundaries, excludes N/A/undone/adjust, and computes MoM & category share" do
    bath = create(:category, user: user, name: "ห้องน้ำ")
    kitchen = create(:category, user: user, name: "ครัว")
    soap = create(:item, user: user, category: bath, name: "สบู่", base_unit: "ขวด")
    dish = create(:item, user: user, category: kitchen, name: "น้ำยาล้างจาน", base_unit: "ขวด")

    # 2026-12-01 00:30 +07:00 == 2026-11-30 17:30 UTC -> MUST belong to 2026-12 only
    create(:stock_transaction,
      user: user, item: soap, tx_type: "in", price_status: "known",
      input_qty: 2, base_qty_delta: 2, total_price: 200, unit_price: 100,
      occurred_at: Time.utc(2026, 11, 30, 17, 30, 0))

    # 2026-12 known purchase in kitchen
    create(:stock_transaction,
      user: user, item: dish, tx_type: "in", price_status: "known",
      input_qty: 1, base_qty_delta: 1, total_price: 50, unit_price: 50,
      occurred_at: Time.utc(2026, 12, 10, 5, 0, 0))

    # 2026-12 N/A (unknown) purchase -> excluded from spend, counted in excluded_na_count
    create(:stock_transaction,
      user: user, item: soap, tx_type: "in", price_status: "unknown",
      total_price: nil, unit_price: nil,
      occurred_at: Time.utc(2026, 12, 11, 5, 0, 0))

    # 2026-12 free purchase -> counted in free_tx_count, adds 0
    create(:stock_transaction,
      user: user, item: soap, tx_type: "in", price_status: "free",
      total_price: 0, unit_price: 0,
      occurred_at: Time.utc(2026, 12, 12, 5, 0, 0))

    # 2026-12 undone purchase & adjust -> completely ignored from spend
    create(:stock_transaction,
      user: user, item: soap, tx_type: "in", price_status: "known",
      total_price: 999, unit_price: 999, undone_at: Time.current,
      occurred_at: Time.utc(2026, 12, 13, 5, 0, 0))
    create(:stock_transaction,
      user: user, item: soap, tx_type: "adjust", price_status: "not_applicable",
      total_price: nil, unit_price: nil,
      occurred_at: Time.utc(2026, 12, 14, 5, 0, 0))

    # 2026-11 previous month spend: 2026-11-30 23:30 +07:00 == 2026-11-30 16:30 UTC
    create(:stock_transaction,
      user: user, item: soap, tx_type: "in", price_status: "known",
      total_price: 200, unit_price: 100,
      occurred_at: Time.utc(2026, 11, 30, 16, 30, 0))

    dec = described_class.call(user: user, month: "2026-12")
    expect(dec[:total_spend]).to eq(250.0)
    expect(dec[:known_tx_count]).to eq(2)
    expect(dec[:excluded_na_count]).to eq(1)
    expect(dec[:free_tx_count]).to eq(1)
    expect(dec[:previous_month_spend]).to eq(200.0)
    expect(dec[:mom_delta]).to eq(50.0)
    expect(dec[:mom_percent]).to eq(25.0)
    expect(dec[:by_category].map { |r| [ r[:category_name], r[:amount], r[:percent] ] }).to eq([
      [ "ห้องน้ำ", 200.0, 80.0 ],
      [ "ครัว", 50.0, 20.0 ]
    ])

    nov = described_class.call(user: user, month: "2026-11")
    expect(nov[:total_spend]).to eq(200.0)
  end

  it "computes estimated monthly usage cost, usage MoM, category usage, and top_usage_items with prior price fallback" do
    bath = create(:category, user: user, name: "ห้องน้ำ")
    soap = create(:item, user: user, category: bath, name: "สบู่", base_unit: "ก้อน")
    gift = create(:item, user: user, category: bath, name: "ของขวัญ", base_unit: "ชิ้น")

    # Purchased in Nov at 25/unit; NO purchase in Dec
    create(:stock_transaction,
      user: user, item: soap, tx_type: "in", price_status: "known",
      input_qty: 4, base_qty_delta: 4, total_price: 100, unit_price: 25,
      occurred_at: Time.utc(2026, 11, 10, 5, 0, 0))
    create(:stock_transaction,
      user: user, item: soap, tx_type: "out", price_status: "not_applicable",
      input_qty: 2, base_qty_delta: -2, total_price: nil, unit_price: nil,
      occurred_at: Time.utc(2026, 11, 20, 5, 0, 0))

    # Dec: consumed 3 soap (3 * 25 = 75) and 1 unpriced gift
    create(:stock_transaction,
      user: user, item: soap, tx_type: "out", price_status: "not_applicable",
      input_qty: 3, base_qty_delta: -3, total_price: nil, unit_price: nil,
      occurred_at: Time.utc(2026, 12, 5, 5, 0, 0))
    create(:stock_transaction,
      user: user, item: gift, tx_type: "out", price_status: "not_applicable",
      input_qty: 1, base_qty_delta: -1, total_price: nil, unit_price: nil,
      occurred_at: Time.utc(2026, 12, 6, 5, 0, 0))

    dec = described_class.call(user: user, month: "2026-12")
    expect(dec[:total_spend]).to eq(0.0)
    expect(dec[:total_usage_cost]).to eq(75.0)
    expect(dec[:previous_month_usage_cost]).to eq(50.0)
    expect(dec[:usage_mom_delta]).to eq(25.0)
    expect(dec[:usage_mom_percent]).to eq(50.0)
    expect(dec[:unpriced_out_tx_count]).to eq(1)
    expect(dec[:by_category].first[:usage_amount]).to eq(75.0)
    expect(dec[:by_category].first[:usage_percent]).to eq(100.0)
    expect(dec[:top_usage_items].first[:item_name]).to eq("สบู่")
    expect(dec[:top_usage_items].first[:usage_cost]).to eq(75.0)
  end

  it "rejects malformed month strings" do
    expect {
      described_class.call(user: user, month: "2026-13")
    }.to raise_error(Stock::Errors::ValidationError)
  end
end
