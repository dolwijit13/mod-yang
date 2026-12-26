# frozen_string_literal: true

class CreateItemBrandsAndVariants < ActiveRecord::Migration[8.1]
  def change
    create_table :item_brands do |t|
      t.references :user, null: false, foreign_key: true
      t.references :item, null: false, foreign_key: { on_delete: :cascade }
      t.string :name, null: false

      t.timestamps
    end

    add_index :item_brands, %i[user_id item_id]
    add_index :item_brands, "item_id, LOWER(name)", unique: true, name: "index_item_brands_on_item_id_and_lower_name"

    create_table :item_variants do |t|
      t.references :user, null: false, foreign_key: true
      t.references :item_brand, null: false, foreign_key: { on_delete: :cascade }
      t.string :name, null: false

      t.timestamps
    end

    add_index :item_variants, %i[user_id item_brand_id]
    add_index :item_variants, "item_brand_id, LOWER(name)", unique: true,
      name: "index_item_variants_on_item_brand_id_and_lower_name"
  end
end
