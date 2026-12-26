# This file is auto-generated from the current state of the database. Instead
# of editing this file, please use the migrations feature of Active Record to
# incrementally modify your database, and then regenerate this schema definition.
#
# This file is the source Rails uses to define your schema when running `bin/rails
# db:schema:load`. When creating a new database, `bin/rails db:schema:load` tends to
# be faster and is potentially less error prone than running all of your
# migrations from scratch. Old migrations may fail to apply correctly if those
# migrations use external dependencies or application code.
#
# It's strongly recommended that you check this file into your version control system.

ActiveRecord::Schema[8.1].define(version: 2026_12_27_010000) do
  # These are extensions that must be enabled in order to support this database
  enable_extension "pg_catalog.plpgsql"

  create_table "alert_tasks", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.string "source_type", null: false
    t.bigint "source_id", null: false
    t.string "title", null: false
    t.string "detail"
    t.string "status", default: "pending", null: false
    t.date "snoozed_until"
    t.integer "notify_count", default: 0, null: false
    t.date "last_notified_on"
    t.datetime "resolved_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["user_id", "source_type", "source_id"], name: "index_unique_pending_alert_tasks", unique: true, where: "((status)::text = 'pending'::text)"
    t.index ["user_id", "status", "snoozed_until"], name: "index_alert_tasks_on_user_id_and_status_and_snoozed_until"
    t.index ["user_id"], name: "index_alert_tasks_on_user_id"
    t.check_constraint "notify_count >= 0", name: "alert_tasks_notify_count_non_negative"
    t.check_constraint "source_type::text = ANY (ARRAY['low_stock'::character varying::text, 'custom_reminder'::character varying::text])", name: "alert_tasks_source_type_valid"
    t.check_constraint "status::text = ANY (ARRAY['pending'::character varying::text, 'completed'::character varying::text, 'dismissed'::character varying::text])", name: "alert_tasks_status_valid"
  end

  create_table "categories", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.string "name", null: false
    t.integer "sort_order", default: 0, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index "user_id, lower((name)::text)", name: "index_categories_on_user_id_and_lower_name", unique: true
    t.index ["user_id", "sort_order"], name: "index_categories_on_user_id_and_sort_order"
    t.index ["user_id"], name: "index_categories_on_user_id"
  end

  create_table "custom_reminders", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.string "title", null: false
    t.text "note"
    t.string "recurrence", default: "once", null: false
    t.date "next_due_date", null: false
    t.integer "lead_days", default: 0, null: false
    t.boolean "active", default: true, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["user_id", "active", "next_due_date"], name: "index_custom_reminders_on_user_active_due"
    t.index ["user_id"], name: "index_custom_reminders_on_user_id"
    t.check_constraint "lead_days >= 0 AND lead_days <= 30", name: "custom_reminders_lead_days_range"
    t.check_constraint "recurrence::text = ANY (ARRAY['once'::character varying, 'weekly'::character varying, 'monthly'::character varying, 'yearly'::character varying]::text[])", name: "custom_reminders_recurrence_valid"
  end

  create_table "item_brands", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.bigint "item_id", null: false
    t.string "name", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index "item_id, lower((name)::text)", name: "index_item_brands_on_item_id_and_lower_name", unique: true
    t.index ["item_id"], name: "index_item_brands_on_item_id"
    t.index ["user_id", "item_id"], name: "index_item_brands_on_user_id_and_item_id"
    t.index ["user_id"], name: "index_item_brands_on_user_id"
  end

  create_table "item_variants", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.bigint "item_brand_id", null: false
    t.string "name", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index "item_brand_id, lower((name)::text)", name: "index_item_variants_on_item_brand_id_and_lower_name", unique: true
    t.index ["item_brand_id"], name: "index_item_variants_on_item_brand_id"
    t.index ["user_id", "item_brand_id"], name: "index_item_variants_on_user_id_and_item_brand_id"
    t.index ["user_id"], name: "index_item_variants_on_user_id"
  end

  create_table "items", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.bigint "category_id"
    t.string "name", null: false
    t.string "base_unit", default: "ชิ้น", null: false
    t.string "default_pack_unit"
    t.decimal "default_pack_size", precision: 10, scale: 2
    t.decimal "current_stock", precision: 10, scale: 2, default: "0.0", null: false
    t.decimal "min_stock", precision: 10, scale: 2, default: "1.0", null: false
    t.text "notes"
    t.datetime "archived_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index "user_id, lower((name)::text)", name: "index_items_on_user_id_and_lower_name", unique: true
    t.index ["category_id"], name: "index_items_on_category_id"
    t.index ["user_id", "archived_at"], name: "index_items_on_user_id_and_archived_at"
    t.index ["user_id", "category_id"], name: "index_items_on_user_id_and_category_id"
    t.index ["user_id"], name: "index_items_on_user_id"
    t.check_constraint "current_stock >= 0::numeric", name: "items_current_stock_non_negative"
    t.check_constraint "default_pack_size IS NULL OR default_pack_size > 0::numeric", name: "items_default_pack_size_positive"
    t.check_constraint "min_stock >= 0::numeric", name: "items_min_stock_non_negative"
  end

  create_table "notification_logs", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.bigint "push_subscription_id"
    t.date "dispatch_date", null: false
    t.string "dispatch_kind", default: "daily", null: false
    t.integer "task_count", default: 0, null: false
    t.string "status", null: false
    t.string "error_code"
    t.datetime "sent_at", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["push_subscription_id"], name: "index_notification_logs_on_push_subscription_id"
    t.index ["user_id", "dispatch_kind", "dispatch_date", "status"], name: "index_notification_logs_on_user_kind_date_status"
    t.index ["user_id"], name: "index_notification_logs_on_user_id"
    t.check_constraint "dispatch_kind::text = ANY (ARRAY['daily'::character varying::text, 'zero_stock'::character varying::text, 'test'::character varying::text])", name: "notification_logs_kind_valid"
    t.check_constraint "status::text = ANY (ARRAY['sent'::character varying::text, 'failed'::character varying::text, 'skipped'::character varying::text])", name: "notification_logs_status_valid"
  end

  create_table "push_subscriptions", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.text "endpoint", null: false
    t.text "p256dh_key", null: false
    t.text "auth_key", null: false
    t.string "device_label"
    t.datetime "last_seen_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["endpoint"], name: "index_push_subscriptions_on_endpoint", unique: true
    t.index ["user_id", "updated_at"], name: "index_push_subscriptions_on_user_id_and_updated_at"
    t.index ["user_id"], name: "index_push_subscriptions_on_user_id"
  end

  create_table "sessions", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.string "token_digest", null: false
    t.datetime "expires_at", null: false
    t.datetime "absolute_expires_at", null: false
    t.datetime "last_used_at"
    t.datetime "revoked_at"
    t.string "user_agent"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["token_digest"], name: "index_sessions_on_token_digest", unique: true
    t.index ["user_id", "revoked_at"], name: "index_sessions_on_user_id_and_revoked_at"
    t.index ["user_id"], name: "index_sessions_on_user_id"
  end

  create_table "stock_transactions", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.bigint "item_id", null: false
    t.string "tx_type", null: false
    t.decimal "input_qty", precision: 10, scale: 2, null: false
    t.string "input_unit", null: false
    t.decimal "unit_multiplier", precision: 10, scale: 2, default: "1.0", null: false
    t.decimal "base_qty_delta", precision: 10, scale: 2, null: false
    t.decimal "stock_after", precision: 10, scale: 2, null: false
    t.string "price_status", default: "not_applicable", null: false
    t.decimal "total_price", precision: 10, scale: 2
    t.decimal "unit_price", precision: 10, scale: 4
    t.text "note"
    t.datetime "occurred_at", null: false
    t.datetime "undone_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.bigint "item_brand_id"
    t.bigint "item_variant_id"
    t.index ["item_brand_id"], name: "index_stock_transactions_on_item_brand_id"
    t.index ["item_id", "occurred_at"], name: "index_stock_transactions_on_item_id_and_occurred_at"
    t.index ["item_id"], name: "index_stock_transactions_on_item_id"
    t.index ["item_variant_id"], name: "index_stock_transactions_on_item_variant_id"
    t.index ["user_id", "tx_type", "occurred_at"], name: "idx_on_user_id_tx_type_occurred_at_25d9ccd895"
    t.index ["user_id", "undone_at"], name: "index_stock_transactions_on_user_id_and_undone_at"
    t.index ["user_id"], name: "index_stock_transactions_on_user_id"
    t.check_constraint "item_variant_id IS NULL OR item_brand_id IS NOT NULL", name: "stock_transactions_variant_requires_brand"
    t.check_constraint "price_status::text <> 'known'::text OR total_price IS NOT NULL AND total_price >= 0::numeric", name: "stock_transactions_known_price_present"
    t.check_constraint "price_status::text <> 'unknown'::text OR total_price IS NULL AND unit_price IS NULL", name: "stock_transactions_unknown_price_null"
    t.check_constraint "price_status::text = ANY (ARRAY['known'::character varying::text, 'unknown'::character varying::text, 'free'::character varying::text, 'not_applicable'::character varying::text])", name: "stock_transactions_price_status_valid"
    t.check_constraint "stock_after >= 0::numeric", name: "stock_transactions_stock_after_non_negative"
    t.check_constraint "tx_type::text = ANY (ARRAY['in'::character varying::text, 'out'::character varying::text, 'adjust'::character varying::text])", name: "stock_transactions_tx_type_valid"
  end

  create_table "users", force: :cascade do |t|
    t.string "email", null: false
    t.string "google_sub", null: false
    t.string "name"
    t.string "avatar_url"
    t.string "timezone", default: "Asia/Bangkok", null: false
    t.string "daily_notify_time", default: "09:00", null: false
    t.boolean "notify_on_zero", default: false, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index "lower((email)::text)", name: "index_users_on_lower_email", unique: true
    t.index ["email"], name: "index_users_on_email", unique: true
    t.index ["google_sub"], name: "index_users_on_google_sub", unique: true
  end

  add_foreign_key "alert_tasks", "users"
  add_foreign_key "categories", "users"
  add_foreign_key "custom_reminders", "users"
  add_foreign_key "item_brands", "items", on_delete: :cascade
  add_foreign_key "item_brands", "users"
  add_foreign_key "item_variants", "item_brands", on_delete: :cascade
  add_foreign_key "item_variants", "users"
  add_foreign_key "items", "categories", on_delete: :nullify
  add_foreign_key "items", "users"
  add_foreign_key "notification_logs", "push_subscriptions", on_delete: :nullify
  add_foreign_key "notification_logs", "users"
  add_foreign_key "push_subscriptions", "users"
  add_foreign_key "sessions", "users"
  add_foreign_key "stock_transactions", "item_brands", on_delete: :nullify
  add_foreign_key "stock_transactions", "item_variants", on_delete: :nullify
  add_foreign_key "stock_transactions", "items"
  add_foreign_key "stock_transactions", "users"
end
