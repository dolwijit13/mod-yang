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

  it "enforces brand and variant consistency" do
    user = create(:user)
    item = create(:item, user: user)
    brand = create(:item_brand, user: user, item: item)
    variant = create(:item_variant, user: user, item_brand: brand)

    expect(build(:stock_transaction, user: user, item: item, item_brand: nil, item_variant: variant)).not_to be_valid
    expect(build(:stock_transaction, user: user, item: item, item_brand: brand, item_variant: variant)).to be_valid
  end
end
