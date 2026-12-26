# frozen_string_literal: true

class CreatePushSubscriptionsAndNotificationLogs < ActiveRecord::Migration[8.1]
  def change
    create_table :push_subscriptions do |t|
      t.references :user, null: false, foreign_key: true
      t.text :endpoint, null: false
      t.text :p256dh_key, null: false
      t.text :auth_key, null: false
      t.string :device_label
      t.datetime :last_seen_at

      t.timestamps
    end

    add_index :push_subscriptions, :endpoint, unique: true
    add_index :push_subscriptions, %i[user_id updated_at]

    create_table :notification_logs do |t|
      t.references :user, null: false, foreign_key: true
      t.references :push_subscription, null: true, foreign_key: { on_delete: :nullify }
      t.date :dispatch_date, null: false
      t.string :dispatch_kind, null: false, default: "daily"
      t.integer :task_count, null: false, default: 0
      t.string :status, null: false
      t.string :error_code
      t.datetime :sent_at, null: false

      t.timestamps
    end

    add_index :notification_logs, %i[user_id dispatch_kind dispatch_date status],
      name: "index_notification_logs_on_user_kind_date_status"

    add_check_constraint :notification_logs,
      "dispatch_kind IN ('daily', 'zero_stock', 'test')",
      name: "notification_logs_kind_valid"
    add_check_constraint :notification_logs,
      "status IN ('sent', 'failed', 'skipped')",
      name: "notification_logs_status_valid"
  end
end
