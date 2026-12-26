# frozen_string_literal: true

class AddUniqueNameIndexToItems < ActiveRecord::Migration[8.1]
  def change
    add_index :items, "user_id, LOWER(name)", unique: true, name: "index_items_on_user_id_and_lower_name"
  end
end
