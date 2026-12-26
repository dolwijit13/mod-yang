# frozen_string_literal: true

require "rails_helper"

RSpec.describe Stats::SpendingTrendsService do
  let(:user) { create(:user, timezone: "Asia/Bangkok") }

  it "returns a chronological 6-month series with zero-filled empty months" do
    item = create(:item, user: user)
    now = Time.find_zone("Asia/Bangkok").parse("2026-12-26 12:00:00")

    create(:stock_transaction,
      user: user, item: item, tx_type: "in", price_status: "known",
      total_price: 120, unit_price: 120,
      occurred_at: Time.find_zone("Asia/Bangkok").parse("2026-10-05 10:00:00"))
    create(:stock_transaction,
      user: user, item: item, tx_type: "in", price_status: "unknown",
      total_price: nil, unit_price: nil,
      occurred_at: Time.find_zone("Asia/Bangkok").parse("2026-12-02 10:00:00"))

    result = described_class.call(user: user, months: 6, now: now)
    expect(result[:months].pluck(:month)).to eq(%w[2026-07 2026-08 2026-09 2026-10 2026-11 2026-12])
    oct = result[:months].find { |m| m[:month] == "2026-10" }
    dec = result[:months].find { |m| m[:month] == "2026-12" }
    expect(oct[:total_spend]).to eq(120.0)
    expect(dec[:total_spend]).to eq(0.0)
    expect(dec[:excluded_na_count]).to eq(1)
  end
end
