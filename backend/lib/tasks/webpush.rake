# frozen_string_literal: true

namespace :webpush do
  desc "Generate VAPID public/private key pair for Android Web Push"
  task generate_vapid_keys: :environment do
    require "web-push"
    vapid_key = WebPush.generate_key
    puts "VAPID_PUBLIC_KEY=#{vapid_key.public_key}"
    puts "VAPID_PRIVATE_KEY=#{vapid_key.private_key}"
  end
end
