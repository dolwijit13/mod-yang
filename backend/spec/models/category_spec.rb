# frozen_string_literal: true

require "rails_helper"

RSpec.describe Category, type: :model do
  it "normalizes whitespace and rejects case-insensitive duplicates per user" do
    user = create(:user)
    create(:category, user: user, name: "Kitchen")
    dup = build(:category, user: user, name: "  kitchen ")
    expect(dup).not_to be_valid
  end

  it "allows the same category name for different users" do
    u1 = create(:user)
    u2 = create(:user)
    create(:category, user: u1, name: "ครัว")
    expect(build(:category, user: u2, name: "ครัว")).to be_valid
  end

  it "nullifies items when deleted" do
    item = create(:item)
    item.category.destroy!
    expect(item.reload.category_id).to be_nil
  end
end
