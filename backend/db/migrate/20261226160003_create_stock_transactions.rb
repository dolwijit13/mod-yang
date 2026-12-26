# frozen_string_literal: true

class CreateStockTransactions < ActiveRecord::Migration[8.1]
  def change
    create_table :stock_transactions do |t|
      t.references :user, null: false, foreign_key: true
      t.references :item, null: false, foreign_key: true
      t.string :tx_type, null: false
      t.decimal :input_qty, precision: 10, scale: 2, null: false
      t.string :input_unit, null: false
      t.decimal :unit_multiplier, precision: 10, scale: 2, null: false, default: 1
      t.decimal :base_qty_delta, precision: 10, scale: 2, null: false
      t.decimal :stock_after, precision: 10, scale: 2, null: false
      t.string :price_status, null: false, default: "not_applicable"
      t.decimal :total_price, precision: 10, scale: 2
      t.decimal :unit_price, precision: 10, scale: 4
      t.text :note
      t.datetime :occurred_at, null: false
      t.datetime :undone_at

      t.timestamps
    end

    add_index :stock_transactions, %i[user_id tx_type occurred_at]
    add_index :stock_transactions, %i[item_id occurred_at]
    add_index :stock_transactions, %i[user_id undone_at]

    add_check_constraint :stock_transactions,
      "tx_type IN ('in', 'out', 'adjust')",
      name: "stock_transactions_tx_type_valid"
    add_check_constraint :stock_transactions,
      "price_status IN ('known', 'unknown', 'free', 'not_applicable')",
      name: "stock_transactions_price_status_valid"
    add_check_constraint :stock_transactions,
      "stock_after >= 0",
      name: "stock_transactions_stock_after_non_negative"
    add_check_constraint :stock_transactions,
      "(price_status != 'unknown') OR (total_price IS NULL AND unit_price IS NULL)",
      name: "stock_transactions_unknown_price_null"
    add_check_constraint :stock_transactions,
      "(price_status != 'known') OR (total_price IS NOT NULL AND total_price >= 0)",
      name: "stock_transactions_known_price_present"
  end
end
