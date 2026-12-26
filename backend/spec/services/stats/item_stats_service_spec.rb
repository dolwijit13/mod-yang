# frozen_string_literal: true

require "rails_helper"

RSpec.describe Stats::ItemStatsService do
  let(:user) { create(:user, timezone: "Asia/Bangkok") }

  it "respects Asia/Bangkok month boundaries, excludes N/A/undone/adjust, and computes averages & usage cost" do
    now = Time.utc(2026, 12, 26, 12, 0, 0)
    category = create(:category, user: user, name: "ห้องน้ำ")
    tissue = create(:item,
      user: user, category: category, name: "ทิชชู่", base_unit: "ม้วน",
      current_stock: 6, created_at: now - 40.days)

    # 2026-12-01 00:30 +07:00 == 2026-11-30 17:30 UTC -> belongs to 2026-12
    create(:stock_transaction,
      user: user, item: tissue, tx_type: "in", price_status: "known",
      input_qty: 10, base_qty_delta: 10, total_price: 100, unit_price: 10,
      occurred_at: Time.utc(2026, 11, 30, 17, 30, 0))

    # 2026-12 second known purchase: 10 rolls for 140 -> total 240 for 20 rolls (avg 12/roll)
    create(:stock_transaction,
      user: user, item: tissue, tx_type: "in", price_status: "known",
      input_qty: 10, base_qty_delta: 10, total_price: 140, unit_price: 14,
      occurred_at: Time.utc(2026, 12, 10, 5, 0, 0))

    # 2026-12 N/A, free, undone, adjust
    create(:stock_transaction,
      user: user, item: tissue, tx_type: "in", price_status: "unknown",
      input_qty: 4, base_qty_delta: 4, total_price: nil, unit_price: nil,
      occurred_at: Time.utc(2026, 12, 12, 5, 0, 0))
    create(:stock_transaction,
      user: user, item: tissue, tx_type: "in", price_status: "free",
      input_qty: 2, base_qty_delta: 2, total_price: 0, unit_price: 0,
      occurred_at: Time.utc(2026, 12, 13, 5, 0, 0))
    create(:stock_transaction,
      user: user, item: tissue, tx_type: "in", price_status: "known",
      input_qty: 10, base_qty_delta: 10, total_price: 999, unit_price: 99.9,
      undone_at: now, occurred_at: Time.utc(2026, 12, 14, 5, 0, 0))
    create(:stock_transaction,
      user: user, item: tissue, tx_type: "adjust", price_status: "not_applicable",
      input_qty: 1, base_qty_delta: -1, total_price: nil, unit_price: nil,
      occurred_at: Time.utc(2026, 12, 15, 5, 0, 0))

    # 2026-12 out: 8 rolls -> estimated usage cost = 8 * 12 = 96
    create(:stock_transaction,
      user: user, item: tissue, tx_type: "out", price_status: "not_applicable",
      input_qty: 8, base_qty_delta: -8, total_price: nil, unit_price: nil,
      occurred_at: Time.utc(2026, 12, 20, 5, 0, 0))

    # 2026-11 previous month spend: 2026-11-30 23:30 +07:00 == 2026-11-30 16:30 UTC
    create(:stock_transaction,
      user: user, item: tissue, tx_type: "in", price_status: "known",
      input_qty: 10, base_qty_delta: 10, total_price: 160, unit_price: 16,
      occurred_at: Time.utc(2026, 11, 30, 16, 30, 0))

    stats = described_class.call(user: user, item: tissue, month: "2026-12", months: 6, now: now)

    summary = stats[:month_summary]
    expect(summary[:month]).to eq("2026-12")
    expect(summary[:total_spend]).to eq(240.0)
    expect(summary[:previous_month_spend]).to eq(160.0)
    expect(summary[:mom_delta]).to eq(80.0)
    expect(summary[:mom_percent]).to eq(50.0)
    expect(summary[:known_tx_count]).to eq(2)
    expect(summary[:free_tx_count]).to eq(1)
    expect(summary[:excluded_na_count]).to eq(1)
    expect(summary[:known_qty_in]).to eq(20.0)
    expect(summary[:total_qty_in]).to eq(26.0)
    expect(summary[:avg_unit_price]).to eq(12.0)
    expect(summary[:avg_per_purchase]).to eq(120.0)
    expect(summary[:out_tx_count]).to eq(1)
    expect(summary[:total_qty_out]).to eq(8.0)
    expect(summary[:reference_unit_price]).to eq(12.0)
    expect(summary[:reference_price_source]).to eq("month_avg")
    expect(summary[:estimated_usage_cost]).to eq(96.0)

    averages = stats[:averages]
    # Created 2026-11-16 -> tracked months in 6-month window = 2 (Nov, Dec)
    expect(averages[:tracked_months]).to eq(2)
    expect(averages[:active_purchase_months]).to eq(2)
    expect(averages[:window_total_spend]).to eq(400.0)
    expect(averages[:monthly_spend_avg]).to eq(200.0)
    expect(averages[:overall_avg_unit_price]).to eq(13.33)
    expect(averages[:latest_unit_price]).to eq(14.0)
    expect(averages[:all_time_purchase_count]).to eq(3)

    burn = stats[:burn_rate]
    expect(burn[:consumed_in_window]).to eq(8.0)
    expect(burn[:daily_burn_rate]).to eq(0.2)
    expect(burn[:monthly_burn_qty]).to eq(6.0)
    expect(burn[:estimated_days_remaining]).to eq(30)
    expect(burn[:estimated_monthly_cost]).to eq(84.0)

    dec_point = stats[:trends].find { |p| p[:month] == "2026-12" }
    expect(dec_point[:estimated_usage_cost]).to eq(96.0)

    # Recent purchases newest-first with delta_percent vs previous known purchase
    purchases = stats[:recent_purchases]
    expect(purchases.size).to eq(3)
    expect(purchases[0][:unit_price]).to eq(14.0)
    expect(purchases[0][:delta_percent]).to eq(40.0)
    expect(purchases[1][:unit_price]).to eq(10.0)
    expect(purchases[1][:delta_percent]).to eq(-37.5)
    expect(purchases[2][:unit_price]).to eq(16.0)
    expect(purchases[2][:delta_percent]).to be_nil
  end

  it "falls back to latest_known price when month has out tx only, and nil when no price exists" do
    now = Time.utc(2026, 12, 26, 12, 0, 0)
    item_priced = create(:item, user: user, name: "สบู่", base_unit: "ก้อน", current_stock: 0, created_at: now - 30.days)
    create(:stock_transaction,
      user: user, item: item_priced, tx_type: "in", price_status: "known",
      input_qty: 4, base_qty_delta: 4, total_price: 100, unit_price: 25,
      occurred_at: Time.utc(2026, 11, 10, 5, 0, 0))
    create(:stock_transaction,
      user: user, item: item_priced, tx_type: "out", price_status: "not_applicable",
      input_qty: 3, base_qty_delta: -3, total_price: nil, unit_price: nil,
      occurred_at: Time.utc(2026, 12, 5, 5, 0, 0))

    priced_stats = described_class.call(user: user, item: item_priced, month: "2026-12", now: now)
    expect(priced_stats[:month_summary][:avg_unit_price]).to be_nil
    expect(priced_stats[:month_summary][:reference_unit_price]).to eq(25.0)
    expect(priced_stats[:month_summary][:reference_price_source]).to eq("latest_known")
    expect(priced_stats[:month_summary][:estimated_usage_cost]).to eq(75.0)
    expect(priced_stats[:burn_rate][:estimated_days_remaining]).to eq(0)

    item_unpriced = create(:item, user: user, name: "ของขวัญ", base_unit: "ชิ้น", current_stock: 2, created_at: now - 10.days)
    create(:stock_transaction,
      user: user, item: item_unpriced, tx_type: "out", price_status: "not_applicable",
      input_qty: 1, base_qty_delta: -1, total_price: nil, unit_price: nil,
      occurred_at: Time.utc(2026, 12, 20, 5, 0, 0))

    unpriced_stats = described_class.call(user: user, item: item_unpriced, month: "2026-12", now: now)
    expect(unpriced_stats[:month_summary][:reference_unit_price]).to be_nil
    expect(unpriced_stats[:month_summary][:estimated_usage_cost]).to be_nil
    expect(unpriced_stats[:burn_rate][:estimated_monthly_cost]).to be_nil
  end

  it "compares brand/variant unit prices sorted cheapest first and respects backdated tracked_months" do
    now = Time.utc(2026, 12, 26, 12, 0, 0)
    detergent = create(:item, user: user, name: "น้ำยาซักผ้า", base_unit: "ถุง", created_at: now - 5.days)
    brand_a = create(:item_brand, user: user, item: detergent, name: "BrandA")
    variant_a = create(:item_variant, user: user, item_brand: brand_a, name: "กลิ่นหอม")
    brand_b = create(:item_brand, user: user, item: detergent, name: "BrandB")

    # Backdated 10 months ago -> tracked_months clamped to window_months (6)
    create(:stock_transaction,
      user: user, item: detergent, item_brand: brand_a, item_variant: variant_a,
      tx_type: "in", price_status: "known",
      input_qty: 2, base_qty_delta: 2, total_price: 200, unit_price: 100,
      occurred_at: Time.utc(2026, 2, 10, 5, 0, 0))
    create(:stock_transaction,
      user: user, item: detergent, item_brand: brand_b,
      tx_type: "in", price_status: "known",
      input_qty: 2, base_qty_delta: 2, total_price: 140, unit_price: 70,
      occurred_at: Time.utc(2026, 12, 5, 5, 0, 0))

    stats = described_class.call(user: user, item: detergent, month: "2026-12", months: 6, now: now)
    expect(stats[:averages][:tracked_months]).to eq(6)
    expect(stats[:by_brand].map { |b| [ b[:brand_name], b[:variant_name], b[:avg_unit_price] ] }).to eq([
      [ "BrandB", nil, 70.0 ],
      [ "BrandA", "กลิ่นหอม", 100.0 ]
    ])
  end

  it "rejects malformed month strings" do
    item = create(:item, user: user)
    expect {
      described_class.call(user: user, item: item, month: "2026-13")
    }.to raise_error(Stock::Errors::ValidationError)
  end
end
