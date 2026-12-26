# frozen_string_literal: true

FactoryBot.define do
  factory :custom_reminder do
    association :user
    title { "จ่ายค่าบัตรเครดิต" }
    note { "ตัดบัญชีทุกเดือน" }
    recurrence { "monthly" }
    next_due_date { Date.current }
    lead_days { 0 }
    active { true }
  end
end
