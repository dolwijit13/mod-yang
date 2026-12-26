# frozen_string_literal: true

module Api
  module V1
    class PushController < ApplicationController
      def vapid_public_key
        render json: {
          configured: Notifications::WebPushClient.configured?,
          public_key: Notifications::WebPushClient.public_key
        }, status: :ok
      end

      def subscriptions
        subs = current_user.push_subscriptions.order(updated_at: :desc).map(&:as_json_payload)
        render json: { subscriptions: subs }, status: :ok
      end

      def create_subscription
        sub_params = params.require(:subscription).permit(:endpoint, :device_label, keys: %i[p256dh auth])
        endpoint = sub_params[:endpoint].to_s.strip
        p256dh = sub_params.dig(:keys, :p256dh).to_s
        auth = sub_params.dig(:keys, :auth).to_s

        existing = PushSubscription.find_by(endpoint: endpoint)
        if existing && existing.user_id != current_user.id
          # Re-assign endpoint if browser switched account on the same device
          existing.update!(
            user: current_user,
            p256dh_key: p256dh,
            auth_key: auth,
            device_label: sub_params[:device_label],
            last_seen_at: Time.current
          )
          return render json: { subscription: existing.as_json_payload }, status: :ok
        end

        subscription = existing || current_user.push_subscriptions.new(endpoint: endpoint)
        subscription.assign_attributes(
          p256dh_key: p256dh,
          auth_key: auth,
          device_label: sub_params[:device_label],
          last_seen_at: Time.current
        )
        subscription.save!

        render json: { subscription: subscription.as_json_payload }, status: existing ? :ok : :created
      end

      def destroy_subscription
        endpoint = params[:endpoint].to_s.strip
        if endpoint.present?
          current_user.push_subscriptions.where(endpoint: endpoint).delete_all
        elsif params[:id].present?
          current_user.push_subscriptions.find(params[:id]).destroy!
        end

        render json: { status: "deleted" }, status: :ok
      end

      def test
        unless Notifications::WebPushClient.configured?
          return render json: {
            error: { code: "vapid_not_configured", message: "ยังไม่ได้ตั้งค่า VAPID keys บนเซิร์ฟเวอร์" }
          }, status: :unprocessable_content
        end

        subs = current_user.push_subscriptions.to_a
        if subs.empty?
          return render json: {
            error: { code: "no_subscriptions", message: "ยังไม่มีอุปกรณ์ที่เปิดรับแจ้งเตือน" }
          }, status: :unprocessable_content
        end

        local_today = Time.current.in_time_zone(current_user.timezone).to_date
        payload = {
          title: "ทดสอบแจ้งเตือน (หมดยัง)",
          body: "Android Web Push ใช้งานได้ปกติแล้ว",
          url: "/checklist"
        }

        sent = 0
        expired = 0
        subs.each do |sub|
          Notifications::WebPushClient.deliver(subscription: sub, payload: payload)
          current_user.notification_logs.create!(
            push_subscription: sub,
            dispatch_date: local_today,
            dispatch_kind: "test",
            task_count: 0,
            status: "sent",
            sent_at: Time.current
          )
          sent += 1
        rescue Notifications::WebPushClient::SubscriptionExpiredError
          sub.destroy
          expired += 1
        rescue Notifications::WebPushClient::DeliveryError
          current_user.notification_logs.create!(
            push_subscription: sub,
            dispatch_date: local_today,
            dispatch_kind: "test",
            task_count: 0,
            status: "failed",
            error_code: "delivery_error",
            sent_at: Time.current
          )
        end

        render json: { sent: sent, expired_removed: expired }, status: :ok
      end
    end
  end
end
