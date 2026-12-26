# frozen_string_literal: true

require "rails_helper"

RSpec.describe Stock::ResolveBrandVariantService do
  let(:user) { create(:user) }
  let(:item) { create(:item, user: user, name: "น้ำยาซักผ้า") }

  it "creates new brand and variant and reuses them case-insensitively" do
    b1, v1 = described_class.call(item: item, user: user, brand_name: "Fineline", variant_name: "กลิ่นซากุระ")
    b2, v2 = described_class.call(item: item, user: user, brand_name: " fineline ", variant_name: "กลิ่นซากุระ")

    expect(b2.id).to eq(b1.id)
    expect(v2.id).to eq(v1.id)
    expect(item.item_brands.count).to eq(1)
    expect(b1.item_variants.count).to eq(1)
  end

  it "returns [nil, nil] when both brand and variant are omitted" do
    expect(described_class.call(item: item, user: user)).to eq([ nil, nil ])
  end

  it "rejects variant without brand" do
    expect {
      described_class.call(item: item, user: user, variant_name: "กลิ่นซากุระ")
    }.to raise_error(Stock::Errors::ValidationError, /ยี่ห้อ/)
  end

  it "rejects brand belonging to another item" do
    other_item = create(:item, user: user, name: "สบู่")
    other_brand = create(:item_brand, user: user, item: other_item, name: "Dettol")

    expect {
      described_class.call(item: item, user: user, brand_id: other_brand.id)
    }.to raise_error(Stock::Errors::ValidationError)
  end
end
