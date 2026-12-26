# frozen_string_literal: true

require "rails_helper"

RSpec.describe StockTransaction, type: :model do
  it "enforces price consistency rules" do
    expect(build(:stock_transaction, price_status: "unknown", total_price: nil, unit_price: nil)).to be_valid
    expect(build(:stock_transaction, price_status: "unknown", total_price: 10, unit_price: 10)).not_to be_valid
    expect(build(:stock_transaction, price_status: "known", total_price: nil, unit_price: nil)).not_to be_valid
    expect(build(:stock_transaction, price_status: "free", total_price: 0, unit_price: 0)).to be_valid
    expect(build(:stock_transaction, price_status: "free", total_price: 5, unit_price: 5)).not_to be_valid
  end
end
