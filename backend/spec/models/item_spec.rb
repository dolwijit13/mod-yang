# frozen_string_literal: true

require "rails_helper"

RSpec.describe Item, type: :model do
  it "rejects negative stock or min_stock" do
    expect(build(:item, current_stock: -1)).not_to be_valid
    expect(build(:item, min_stock: -1)).not_to be_valid
  end

  it "requires paired pack unit and pack size" do
    expect(build(:item, default_pack_unit: "แพ็ค", default_pack_size: nil)).not_to be_valid
    expect(build(:item, default_pack_unit: nil, default_pack_size: 6)).not_to be_valid
    expect(build(:item, default_pack_unit: "แพ็ค", default_pack_size: 0)).not_to be_valid
    expect(build(:item, :with_pack)).to be_valid
  end

  it "rejects attaching a category owned by another user" do
    owner = create(:user)
    other = create(:user)
    other_cat = create(:category, user: other)
    expect(build(:item, user: owner, category: other_cat)).not_to be_valid
  end

  it "computes stock_status accurately" do
    expect(build(:item, current_stock: 0, min_stock: 2).stock_status).to eq("out")
    expect(build(:item, current_stock: 2, min_stock: 2).stock_status).to eq("low")
    expect(build(:item, current_stock: 3, min_stock: 2).stock_status).to eq("ok")
  end

  it "rejects case-insensitive duplicate names per user" do
    user = create(:user)
    create(:item, user: user, name: "Fineline")
    expect(build(:item, user: user, name: "  fineline ")).not_to be_valid
  end
end
