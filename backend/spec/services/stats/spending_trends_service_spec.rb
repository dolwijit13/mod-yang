# frozen_string_literal: true

require "rails_helper"

RSpec.describe Stats::SpendingTrendsService do
  let(:user) { create(:user, timezone: "Asia/Bangkok") }

  it "returns a chronological 6-month series with zero-filled empty months" do
    item = create(:item, user: user)
    now = Time.find_zone("Asia/Bangkok").parse("2026-12-26 12:00:00")

    create(:stock_transaction,
      user: user, item: item, tx_type: "in", price_status: "known",
      input_qty: 2, base_qty_delta: 2, total_price: 120, unit_price: 60,
      occurred_at: Time.find_zone("Asia/Bangkok").parse("2026-10-05 10:00:00"))
    create(:stock_transaction,
      user: user, item: item, tx_type: "out", price_status: "not_applicable",
      input_qty: 1, base_qty_delta: -1, total_price: nil, unit_price: nil,
      occurred_at: Time.find_zone("Asia/Bangkok").parse("2026-11-12 10:00:00"))
    create(:stock_transaction,
      user: user, item: item, tx_type: "in", price_status: "unknown",
      total_price: nil, unit_price: nil,
      occurred_at: Time.find_zone("Asia/Bangkok").parse("2026-12-02 10:00:00"))

    result = described_class.call(user: user, months: 6, now: now)
    expect(result[:months].pluck(:month)).to eq(%w[2026-07 2026-08 2026-09 2026-10 2026-11 2026-12])
    oct = result[:months].find { |m| m[:month] == "2026-10" }
    nov = result[:months].find { |m| m[:month] == "2026-11" }
    dec = result[:months].find { |m| m[:month] == "2026-12" }
    expect(oct[:total_spend]).to eq(120.0)
    expect(oct[:estimated_usage_cost]).to eq(0.0)
    expect(nov[:total_spend]).to eq(0.0)
    expect(nov[:estimated_usage_cost]).to eq(60.0)
    expect(nov[:out_tx_count]).to eq(1)
    expect(dec[:total_spend]).to eq(0.0)
    expect(dec[:excluded_na_count]).to eq(1)
  end
end
