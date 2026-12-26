# frozen_string_literal: true

class CreateAlertTasks < ActiveRecord::Migration[8.1]
  def change
    create_table :alert_tasks do |t|
      t.references :user, null: false, foreign_key: true
      t.string :source_type, null: false
      t.bigint :source_id, null: false
      t.string :title, null: false
      t.string :detail
      t.string :status, null: false, default: "pending"
      t.date :snoozed_until
      t.integer :notify_count, null: false, default: 0
      t.date :last_notified_on
      t.datetime :resolved_at

      t.timestamps
    end

    add_index :alert_tasks, %i[user_id source_type source_id],
      unique: true,
      where: "status = 'pending'",
      name: "index_unique_pending_alert_tasks"
    add_index :alert_tasks, %i[user_id status snoozed_until]

    add_check_constraint :alert_tasks,
      "source_type IN ('low_stock', 'custom_reminder')",
      name: "alert_tasks_source_type_valid"
    add_check_constraint :alert_tasks,
      "status IN ('pending', 'completed', 'dismissed')",
      name: "alert_tasks_status_valid"
    add_check_constraint :alert_tasks,
      "notify_count >= 0",
      name: "alert_tasks_notify_count_non_negative"
  end
end
