# frozen_string_literal: true

class CreateUsers < ActiveRecord::Migration[8.1]
  def change
    create_table :users do |t|
      t.string :email, null: false
      t.string :google_sub, null: false
      t.string :name
      t.string :avatar_url
      t.string :timezone, null: false, default: "Asia/Bangkok"
      t.string :daily_notify_time, null: false, default: "09:00"
      t.boolean :notify_on_zero, null: false, default: false

      t.timestamps
    end

    add_index :users, :email, unique: true
    add_index :users, "LOWER(email)", unique: true, name: "index_users_on_lower_email"
    add_index :users, :google_sub, unique: true
  end
end
