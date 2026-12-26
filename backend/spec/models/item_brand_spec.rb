# frozen_string_literal: true

require "rails_helper"

RSpec.describe ItemBrand, type: :model do
  it "enforces case-insensitive uniqueness per item and allows reuse across items" do
    user = create(:user)
    item1 = create(:item, user: user, name: "น้ำยาซักผ้า")
    item2 = create(:item, user: user, name: "น้ำยาปรับผ้านุ่ม")

    create(:item_brand, user: user, item: item1, name: "Fineline")
    expect(build(:item_brand, user: user, item: item1, name: " fineline ")).not_to be_valid
    expect(build(:item_brand, user: user, item: item2, name: "Fineline")).to be_valid
  end

  it "rejects cross-user item ownership" do
    u1 = create(:user)
    u2 = create(:user)
    item = create(:item, user: u1)
    expect(build(:item_brand, user: u2, item: item)).not_to be_valid
  end
end
