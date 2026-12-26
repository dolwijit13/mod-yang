# frozen_string_literal: true

require "rails_helper"

RSpec.describe CustomReminder, type: :model do
  let(:user) { create(:user, timezone: "Asia/Bangkok") }

  it "validates recurrence and weekly lead_days limit" do
    reminder = build(:custom_reminder, user: user, recurrence: "weekly", lead_days: 7)
    expect(reminder).not_to be_valid
    expect(reminder.errors[:lead_days]).to be_present

    reminder.lead_days = 6
    expect(reminder).to be_valid

    bad = build(:custom_reminder, user: user, recurrence: "daily")
    expect(bad).not_to be_valid
  end

  it "advances once, weekly, monthly (month-end safe), yearly (leap-year safe), and catches up overdue dates" do
    once = create(:custom_reminder, user: user, recurrence: "once", next_due_date: Date.new(2026, 12, 27))
    once.advance_after!(Date.new(2026, 12, 27))
    expect(once.reload.active).to be(false)

    weekly = create(:custom_reminder, user: user, recurrence: "weekly", next_due_date: Date.new(2026, 12, 1))
    # Overdue by 15 days -> advances past Dec 16 to Dec 22
    weekly.advance_after!(Date.new(2026, 12, 16))
    expect(weekly.reload.next_due_date).to eq(Date.new(2026, 12, 22))

    # Jan 31 -> Feb 28 (non-leap year 2027), and from Jan 31 skipping 2 months -> Mar 31
    monthly = create(:custom_reminder, user: user, recurrence: "monthly", next_due_date: Date.new(2027, 1, 31))
    monthly.advance_after!(Date.new(2027, 1, 31))
    expect(monthly.reload.next_due_date).to eq(Date.new(2027, 2, 28))

    monthly_skip = create(:custom_reminder, user: user, recurrence: "monthly", next_due_date: Date.new(2027, 1, 31))
    monthly_skip.advance_after!(Date.new(2027, 3, 1))
    expect(monthly_skip.reload.next_due_date).to eq(Date.new(2027, 3, 31))

    # Leap year Feb 29 -> Feb 28 next year
    yearly = create(:custom_reminder, user: user, recurrence: "yearly", next_due_date: Date.new(2024, 2, 29))
    yearly.advance_after!(Date.new(2024, 2, 29))
    expect(yearly.reload.next_due_date).to eq(Date.new(2025, 2, 28))
  end

  it "filters due_on accurately using lead_days" do
    today = Date.new(2026, 12, 27)
    r_due = create(:custom_reminder, user: user, next_due_date: today + 3.days, lead_days: 3)
    r_future = create(:custom_reminder, user: user, next_due_date: today + 4.days, lead_days: 3)
    r_paused = create(:custom_reminder, user: user, next_due_date: today, lead_days: 0, active: false)

    due_ids = user.custom_reminders.due_on(today).pluck(:id)
    expect(due_ids).to include(r_due.id)
    expect(due_ids).not_to include(r_future.id, r_paused.id)
  end
end
