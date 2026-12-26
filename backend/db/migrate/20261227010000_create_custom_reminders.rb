# frozen_string_literal: true

class CreateCustomReminders < ActiveRecord::Migration[8.1]
  def change
    create_table :custom_reminders do |t|
      t.references :user, null: false, foreign_key: true
      t.string :title, null: false
      t.text :note
      t.string :recurrence, null: false, default: "once"
      t.date :next_due_date, null: false
      t.integer :lead_days, null: false, default: 0
      t.boolean :active, null: false, default: true

      t.timestamps
    end

    add_index :custom_reminders, [ :user_id, :active, :next_due_date ],
      name: "index_custom_reminders_on_user_active_due"
    add_check_constraint :custom_reminders,
      "recurrence IN ('once', 'weekly', 'monthly', 'yearly')",
      name: "custom_reminders_recurrence_valid"
    add_check_constraint :custom_reminders,
      "lead_days >= 0 AND lead_days <= 30",
      name: "custom_reminders_lead_days_range"
  end
end
