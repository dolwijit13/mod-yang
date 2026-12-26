# frozen_string_literal: true

require "rails_helper"

RSpec.describe Session, type: :model do
  let(:user) { create(:user) }

  describe ".issue_for!" do
    it "stores only the SHA-256 digest and never the raw token" do
      session, raw_token = described_class.issue_for!(user, user_agent: "Android Chrome")
      expect(raw_token.length).to be >= 32
      expect(session.token_digest).to eq(Digest::SHA256.hexdigest(raw_token))
      expect(session.token_digest).not_to eq(raw_token)
    end

    it "sets sliding and absolute expiration windows" do
      session, = described_class.issue_for!(user)
      expect(session.expires_at).to be_within(5.seconds).of(30.days.from_now)
      expect(session.absolute_expires_at).to be_within(5.seconds).of(90.days.from_now)
    end
  end

  describe ".authenticate" do
    it "returns the session for a valid raw token" do
      session, raw_token = described_class.issue_for!(user)
      expect(described_class.authenticate(raw_token)).to eq(session)
    end

    it "returns nil for blank, unknown, revoked, or expired tokens" do
      expect(described_class.authenticate(nil)).to be_nil
      expect(described_class.authenticate("")).to be_nil
      expect(described_class.authenticate("nonexistent")).to be_nil

      session, raw_token = described_class.issue_for!(user)
      session.update!(revoked_at: Time.current)
      expect(described_class.authenticate(raw_token)).to be_nil

      session2, raw_token2 = described_class.issue_for!(user)
      session2.update!(expires_at: 1.minute.ago)
      expect(described_class.authenticate(raw_token2)).to be_nil

      session3, raw_token3 = described_class.issue_for!(user)
      session3.update!(absolute_expires_at: 1.minute.ago)
      expect(described_class.authenticate(raw_token3)).to be_nil
    end

    it "extends sliding expiry capped at absolute_expires_at" do
      session, raw_token = described_class.issue_for!(user)
      abs_expiry = 5.days.from_now
      session.update!(last_used_at: 2.hours.ago, expires_at: 2.days.from_now, absolute_expires_at: abs_expiry)

      authenticated = described_class.authenticate(raw_token)
      expect(authenticated.expires_at).to be_within(1.second).of(abs_expiry)
    end
  end

  describe ".revoke_all_for!" do
    it "revokes all active sessions for the user" do
      _, token1 = described_class.issue_for!(user)
      _, token2 = described_class.issue_for!(user)

      described_class.revoke_all_for!(user)

      expect(described_class.authenticate(token1)).to be_nil
      expect(described_class.authenticate(token2)).to be_nil
    end
  end
end
