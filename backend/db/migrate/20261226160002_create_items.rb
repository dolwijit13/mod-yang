# frozen_string_literal: true

class CreateItems < ActiveRecord::Migration[8.1]
  def change
    create_table :items do |t|
      t.references :user, null: false, foreign_key: true
      t.references :category, null: true, foreign_key: { on_delete: :nullify }
      t.string :name, null: false
      t.string :base_unit, null: false, default: "ชิ้น"
      t.string :default_pack_unit
      t.decimal :default_pack_size, precision: 10, scale: 2
      t.decimal :current_stock, precision: 10, scale: 2, null: false, default: 0
      t.decimal :min_stock, precision: 10, scale: 2, null: false, default: 1
      t.text :notes
      t.datetime :archived_at

      t.timestamps
    end

    add_index :items, %i[user_id archived_at]
    add_index :items, %i[user_id category_id]
    add_check_constraint :items, "current_stock >= 0", name: "items_current_stock_non_negative"
    add_check_constraint :items, "min_stock >= 0", name: "items_min_stock_non_negative"
    add_check_constraint :items, "default_pack_size IS NULL OR default_pack_size > 0",
      name: "items_default_pack_size_positive"
  end
end
