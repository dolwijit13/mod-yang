# frozen_string_literal: true

class CreateSessions < ActiveRecord::Migration[8.1]
  def change
    create_table :sessions do |t|
      t.references :user, null: false, foreign_key: true
      t.string :token_digest, null: false
      t.datetime :expires_at, null: false
      t.datetime :absolute_expires_at, null: false
      t.datetime :last_used_at
      t.datetime :revoked_at
      t.string :user_agent

      t.timestamps
    end

    add_index :sessions, :token_digest, unique: true
    add_index :sessions, %i[user_id revoked_at]
  end
end
