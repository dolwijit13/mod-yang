# frozen_string_literal: true

module Notifications
  class SendZeroStockAlertService
    def self.call(item:)
      new(item: item).call
    end

    def initialize(item:)
      @item = item
    end

    def call
      user = @item.user
      return unless user.notify_on_zero?
      return unless WebPushClient.configured?

      subscriptions = user.push_subscriptions.to_a
      return if subscriptions.empty?

      local_date = Time.current.in_time_zone(user.timezone).to_date
      payload = {
        title: "ของหมดแล้ว: #{@item.name}",
        body: "สต็อกเหลือ 0 #{@item.base_unit} กดเพื่อเปิดรายการต้องซื้อ",
        url: "/checklist"
      }

      subscriptions.each do |sub|
        deliver_one(user: user, subscription: sub, local_date: local_date, payload: payload)
      end
    rescue StandardError => e
      Rails.logger.warn("Zero-stock push skipped: #{e.class}")
    end

    private

    def deliver_one(user:, subscription:, local_date:, payload:)
      WebPushClient.deliver(subscription: subscription, payload: payload)
      user.notification_logs.create!(
        push_subscription: subscription,
        dispatch_date: local_date,
        dispatch_kind: "zero_stock",
        task_count: 1,
        status: "sent",
        sent_at: Time.current
      )
    rescue WebPushClient::SubscriptionExpiredError
      subscription.destroy
      user.notification_logs.create!(
        push_subscription: nil,
        dispatch_date: local_date,
        dispatch_kind: "zero_stock",
        task_count: 1,
        status: "failed",
        error_code: "subscription_expired",
        sent_at: Time.current
      )
    rescue WebPushClient::DeliveryError
      user.notification_logs.create!(
        push_subscription: subscription,
        dispatch_date: local_date,
        dispatch_kind: "zero_stock",
        task_count: 1,
        status: "failed",
        error_code: "delivery_error",
        sent_at: Time.current
      )
    end
  end
end
