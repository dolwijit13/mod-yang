# frozen_string_literal: true

class AddBrandAndVariantToStockTransactions < ActiveRecord::Migration[8.1]
  def change
    add_reference :stock_transactions, :item_brand, null: true, foreign_key: { on_delete: :nullify }
    add_reference :stock_transactions, :item_variant, null: true, foreign_key: { on_delete: :nullify }

    add_check_constraint :stock_transactions,
      "item_variant_id IS NULL OR item_brand_id IS NOT NULL",
      name: "stock_transactions_variant_requires_brand"
  end
end
