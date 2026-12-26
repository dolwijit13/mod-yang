# frozen_string_literal: true

FactoryBot.define do
  factory :push_subscription do
    user
    sequence(:endpoint) { |n| "https://fcm.googleapis.com/fcm/send/device-#{n}" }
    p256dh_key { "BOrGtestP256dhKeyValue1234567890" }
    auth_key { "testAuthKeyValue123456" }
    device_label { "Pixel Android" }
    last_seen_at { Time.current }
  end
end
