# frozen_string_literal: true

require "web-push"

module Notifications
  class WebPushClient
    class NotConfiguredError < StandardError; end
    class SubscriptionExpiredError < StandardError; end
    class DeliveryError < StandardError; end

    def self.configured?
      ENV["VAPID_PUBLIC_KEY"].present? && ENV["VAPID_PRIVATE_KEY"].present?
    end

    def self.public_key
      ENV["VAPID_PUBLIC_KEY"].to_s.strip.presence
    end

    def self.deliver(subscription:, payload:)
      raise NotConfiguredError, "VAPID keys are not configured" unless configured?

      WebPush.payload_send(
        message: payload.to_json,
        endpoint: subscription.endpoint,
        p256dh: subscription.p256dh_key,
        auth: subscription.auth_key,
        vapid: {
          subject: ENV.fetch("VAPID_SUBJECT", "mailto:admin@mod-yang.local"),
          public_key: ENV["VAPID_PUBLIC_KEY"],
          private_key: ENV["VAPID_PRIVATE_KEY"]
        }
      )
    rescue WebPush::ExpiredSubscription, WebPush::InvalidSubscription => e
      raise SubscriptionExpiredError, e.message
    rescue WebPush::ResponseError => e
      code = e.response&.code.to_i
      raise SubscriptionExpiredError, e.message if [ 404, 410 ].include?(code)

      raise DeliveryError, "Web push failed (#{code})"
    rescue StandardError => e
      raise DeliveryError, "Web push failed (#{e.class})"
    end
  end
end
