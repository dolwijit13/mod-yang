# frozen_string_literal: true

require "rails_helper"

RSpec.describe ItemVariant, type: :model do
  it "enforces case-insensitive uniqueness per brand" do
    user = create(:user)
    brand = create(:item_brand, user: user, name: "Fineline")
    create(:item_variant, user: user, item_brand: brand, name: "Pink")
    expect(build(:item_variant, user: user, item_brand: brand, name: " pink ")).not_to be_valid
  end

  it "allows same variant name under different brands" do
    user = create(:user)
    item = create(:item, user: user)
    b1 = create(:item_brand, user: user, item: item, name: "Fineline")
    b2 = create(:item_brand, user: user, item: item, name: "Attack")
    create(:item_variant, user: user, item_brand: b1, name: "Original")
    expect(build(:item_variant, user: user, item_brand: b2, name: "Original")).to be_valid
  end
end
