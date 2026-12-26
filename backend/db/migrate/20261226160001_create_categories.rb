# frozen_string_literal: true

class CreateCategories < ActiveRecord::Migration[8.1]
  def change
    create_table :categories do |t|
      t.references :user, null: false, foreign_key: true
      t.string :name, null: false
      t.integer :sort_order, null: false, default: 0

      t.timestamps
    end

    add_index :categories, %i[user_id sort_order]
    add_index :categories, "user_id, LOWER(name)", unique: true, name: "index_categories_on_user_id_and_lower_name"
  end
end
