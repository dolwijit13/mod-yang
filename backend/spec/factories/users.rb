# frozen_string_literal: true

FactoryBot.define do
  factory :user do
    sequence(:email) { |n| "owner#{n}@example.com" }
    sequence(:google_sub) { |n| "google-sub-#{n}" }
    name { "Test Owner" }
    avatar_url { "https://lh3.googleusercontent.com/a/default" }
    timezone { "Asia/Bangkok" }
    daily_notify_time { "09:00" }
    notify_on_zero { false }
  end
end
