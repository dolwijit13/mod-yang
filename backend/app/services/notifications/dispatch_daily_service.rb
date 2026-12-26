# frozen_string_literal: true

module Notifications
  class DispatchDailyService
    def self.call(now: Time.current, force: false)
      new(now: now, force: force).call
    end

    def initialize(now:, force:)
      @now = now
      @force = force
    end

    def call
      results = { users_processed: 0, sent: 0, skipped: 0, failed: 0, expired_removed: 0 }

      User.find_each do |user|
        results[:users_processed] += 1
        outcome = dispatch_for_user(user)
        results[:sent] += outcome[:sent]
        results[:skipped] += outcome[:skipped]
        results[:failed] += outcome[:failed]
        results[:expired_removed] += outcome[:expired_removed]
      end

      results
    end

    private

    def dispatch_for_user(user)
      outcome = { sent: 0, skipped: 0, failed: 0, expired_removed: 0 }
      local_today = @now.in_time_zone(user.timezone).to_date

      unless @force
        already_sent = user.notification_logs.exists?(
          dispatch_kind: "daily",
          dispatch_date: local_today,
          status: "sent"
        )
        if already_sent
          outcome[:skipped] += 1
          return outcome
        end
      end

      Alerts::SyncDueCustomRemindersService.call(user: user, local_today: local_today)

      due_tasks = user.alert_tasks.active_for_date(local_today).ordered_for_checklist.to_a
      if due_tasks.empty?
        outcome[:skipped] += 1
        return outcome
      end

      subscriptions = user.push_subscriptions.to_a
      if subscriptions.empty?
        user.notification_logs.create!(
          dispatch_date: local_today,
          dispatch_kind: "daily",
          task_count: due_tasks.size,
          status: "skipped",
          error_code: "no_subscriptions",
          sent_at: @now
        )
        outcome[:skipped] += 1
        return outcome
      end

      unless WebPushClient.configured?
        user.notification_logs.create!(
          dispatch_date: local_today,
          dispatch_kind: "daily",
          task_count: due_tasks.size,
          status: "skipped",
          error_code: "vapid_not_configured",
          sent_at: @now
        )
        outcome[:skipped] += 1
        return outcome
      end

      payload = build_grouped_payload(due_tasks)
      user_sent_count = 0

      subscriptions.each do |sub|
        WebPushClient.deliver(subscription: sub, payload: payload)
        user.notification_logs.create!(
          push_subscription: sub,
          dispatch_date: local_today,
          dispatch_kind: "daily",
          task_count: due_tasks.size,
          status: "sent",
          sent_at: @now
        )
        user_sent_count += 1
        outcome[:sent] += 1
      rescue WebPushClient::SubscriptionExpiredError
        sub.destroy
        outcome[:expired_removed] += 1
        user.notification_logs.create!(
          push_subscription: nil,
          dispatch_date: local_today,
          dispatch_kind: "daily",
          task_count: due_tasks.size,
          status: "failed",
          error_code: "subscription_expired",
          sent_at: @now
        )
        outcome[:failed] += 1
      rescue WebPushClient::DeliveryError
        user.notification_logs.create!(
          push_subscription: sub,
          dispatch_date: local_today,
          dispatch_kind: "daily",
          task_count: due_tasks.size,
          status: "failed",
          error_code: "delivery_error",
          sent_at: @now
        )
        outcome[:failed] += 1
      end

      if user_sent_count.positive?
        task_ids = due_tasks.map(&:id)
        AlertTask.where(id: task_ids).update_all([
          "notify_count = notify_count + 1, last_notified_on = ?, updated_at = ?",
          local_today,
          @now
        ])
      end

      outcome
    end

    def build_grouped_payload(due_tasks)
      has_repeat = due_tasks.any? { |task| task.notify_count.positive? }
      has_low_stock = due_tasks.any? { |task| task.source_type == "low_stock" }
      has_reminder = due_tasks.any? { |task| task.source_type == "custom_reminder" }
      count = due_tasks.size

      title =
        if has_low_stock && !has_reminder
          has_repeat ? "เตือนซ้ำ: ยังเหลือ #{count} รายการต้องซื้อ" : "ของใกล้หมด #{count} รายการ"
        elsif !has_low_stock && has_reminder
          has_repeat ? "เตือนซ้ำ: ยังเหลือ #{count} รายการต้องทำ" : "แจ้งเตือน #{count} รายการ"
        else
          has_repeat ? "เตือนซ้ำ: ยังเหลือ #{count} รายการต้องจัดการ" : "รายการต้องจัดการ #{count} รายการ"
        end

      preview_names = due_tasks.first(3).map { |task| task.title.sub(/\Aซื้อ\s+/, "") }
      extra = count - preview_names.size
      body = preview_names.join(", ")
      body = "#{body} และอีก #{extra} รายการ" if extra.positive?

      { title: title, body: body, url: "/checklist" }
    end
  end
end
