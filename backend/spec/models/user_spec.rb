# frozen_string_literal: true

require "rails_helper"

RSpec.describe User, type: :model do
  describe "validations" do
    it "is valid with valid attributes" do
      expect(build(:user)).to be_valid
    end

    it "normalizes email to lowercase and stripped" do
      user = create(:user, email: "  Owner@Gmail.COM ")
      expect(user.email).to eq("owner@gmail.com")
    end

    it "rejects duplicate emails case-insensitively" do
      create(:user, email: "owner@gmail.com")
      dup = build(:user, email: "OWNER@GMAIL.COM")
      expect(dup).not_to be_valid
      expect(dup.errors[:email]).to be_present
    end

    it "rejects duplicate google_sub" do
      create(:user, google_sub: "sub-123")
      dup = build(:user, google_sub: "sub-123")
      expect(dup).not_to be_valid
    end

    it "rejects invalid IANA timezone" do
      user = build(:user, timezone: "Mars/Olympus")
      expect(user).not_to be_valid
      expect(user.errors[:timezone]).to be_present
    end

    it "rejects invalid daily_notify_time" do
      user = build(:user, daily_notify_time: "25:99")
      expect(user).not_to be_valid
      expect(user.errors[:daily_notify_time]).to be_present
    end
  end

  describe "#as_profile_json" do
    it "returns only safe public profile attributes" do
      user = create(:user)
      json = user.as_profile_json
      expect(json.keys).to contain_exactly(:id, :email, :name, :avatar_url, :timezone, :daily_notify_time, :notify_on_zero)
      expect(json).not_to have_key(:google_sub)
    end
  end
end
