-- Baseline schema matching backend/db/schema.rb (11 tables)
-- Used to bootstrap fresh local development/test PostgreSQL databases.
-- Production Supabase already has these tables and data.

CREATE TABLE IF NOT EXISTS users (
  id BIGSERIAL PRIMARY KEY,
  email VARCHAR NOT NULL,
  google_sub VARCHAR NOT NULL,
  name VARCHAR,
  avatar_url VARCHAR,
  timezone VARCHAR NOT NULL DEFAULT 'Asia/Bangkok',
  daily_notify_time VARCHAR NOT NULL DEFAULT '09:00',
  notify_on_zero BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP(6) WITHOUT TIME ZONE NOT NULL DEFAULT (NOW() AT TIME ZONE 'UTC'),
  updated_at TIMESTAMP(6) WITHOUT TIME ZONE NOT NULL DEFAULT (NOW() AT TIME ZONE 'UTC')
);
CREATE UNIQUE INDEX IF NOT EXISTS index_users_on_email ON users (email);
CREATE UNIQUE INDEX IF NOT EXISTS index_users_on_lower_email ON users (LOWER(email));
CREATE UNIQUE INDEX IF NOT EXISTS index_users_on_google_sub ON users (google_sub);

CREATE TABLE IF NOT EXISTS sessions (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id),
  token_digest VARCHAR NOT NULL,
  expires_at TIMESTAMP(6) WITHOUT TIME ZONE NOT NULL,
  absolute_expires_at TIMESTAMP(6) WITHOUT TIME ZONE NOT NULL,
  last_used_at TIMESTAMP(6) WITHOUT TIME ZONE,
  revoked_at TIMESTAMP(6) WITHOUT TIME ZONE,
  user_agent VARCHAR,
  created_at TIMESTAMP(6) WITHOUT TIME ZONE NOT NULL DEFAULT (NOW() AT TIME ZONE 'UTC'),
  updated_at TIMESTAMP(6) WITHOUT TIME ZONE NOT NULL DEFAULT (NOW() AT TIME ZONE 'UTC')
);
CREATE UNIQUE INDEX IF NOT EXISTS index_sessions_on_token_digest ON sessions (token_digest);
CREATE INDEX IF NOT EXISTS index_sessions_on_user_id ON sessions (user_id);
CREATE INDEX IF NOT EXISTS index_sessions_on_user_id_and_revoked_at ON sessions (user_id, revoked_at);

CREATE TABLE IF NOT EXISTS categories (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id),
  name VARCHAR NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP(6) WITHOUT TIME ZONE NOT NULL DEFAULT (NOW() AT TIME ZONE 'UTC'),
  updated_at TIMESTAMP(6) WITHOUT TIME ZONE NOT NULL DEFAULT (NOW() AT TIME ZONE 'UTC')
);
CREATE UNIQUE INDEX IF NOT EXISTS index_categories_on_user_id_and_lower_name ON categories (user_id, LOWER(name));
CREATE INDEX IF NOT EXISTS index_categories_on_user_id ON categories (user_id);
CREATE INDEX IF NOT EXISTS index_categories_on_user_id_and_sort_order ON categories (user_id, sort_order);

CREATE TABLE IF NOT EXISTS items (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id),
  category_id BIGINT REFERENCES categories(id) ON DELETE SET NULL,
  name VARCHAR NOT NULL,
  base_unit VARCHAR NOT NULL DEFAULT 'ชิ้น',
  default_pack_unit VARCHAR,
  default_pack_size NUMERIC(10, 2),
  current_stock NUMERIC(10, 2) NOT NULL DEFAULT 0.0,
  min_stock NUMERIC(10, 2) NOT NULL DEFAULT 1.0,
  notes TEXT,
  archived_at TIMESTAMP(6) WITHOUT TIME ZONE,
  created_at TIMESTAMP(6) WITHOUT TIME ZONE NOT NULL DEFAULT (NOW() AT TIME ZONE 'UTC'),
  updated_at TIMESTAMP(6) WITHOUT TIME ZONE NOT NULL DEFAULT (NOW() AT TIME ZONE 'UTC'),
  CONSTRAINT items_current_stock_non_negative CHECK (current_stock >= 0),
  CONSTRAINT items_default_pack_size_positive CHECK (default_pack_size IS NULL OR default_pack_size > 0),
  CONSTRAINT items_min_stock_non_negative CHECK (min_stock >= 0)
);
CREATE UNIQUE INDEX IF NOT EXISTS index_items_on_user_id_and_lower_name ON items (user_id, LOWER(name));
CREATE INDEX IF NOT EXISTS index_items_on_category_id ON items (category_id);
CREATE INDEX IF NOT EXISTS index_items_on_user_id ON items (user_id);
CREATE INDEX IF NOT EXISTS index_items_on_user_id_and_archived_at ON items (user_id, archived_at);
CREATE INDEX IF NOT EXISTS index_items_on_user_id_and_category_id ON items (user_id, category_id);

CREATE TABLE IF NOT EXISTS item_brands (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id),
  item_id BIGINT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  name VARCHAR NOT NULL,
  created_at TIMESTAMP(6) WITHOUT TIME ZONE NOT NULL DEFAULT (NOW() AT TIME ZONE 'UTC'),
  updated_at TIMESTAMP(6) WITHOUT TIME ZONE NOT NULL DEFAULT (NOW() AT TIME ZONE 'UTC')
);
CREATE UNIQUE INDEX IF NOT EXISTS index_item_brands_on_item_id_and_lower_name ON item_brands (item_id, LOWER(name));
CREATE INDEX IF NOT EXISTS index_item_brands_on_item_id ON item_brands (item_id);
CREATE INDEX IF NOT EXISTS index_item_brands_on_user_id ON item_brands (user_id);
CREATE INDEX IF NOT EXISTS index_item_brands_on_user_id_and_item_id ON item_brands (user_id, item_id);

CREATE TABLE IF NOT EXISTS item_variants (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id),
  item_brand_id BIGINT NOT NULL REFERENCES item_brands(id) ON DELETE CASCADE,
  name VARCHAR NOT NULL,
  created_at TIMESTAMP(6) WITHOUT TIME ZONE NOT NULL DEFAULT (NOW() AT TIME ZONE 'UTC'),
  updated_at TIMESTAMP(6) WITHOUT TIME ZONE NOT NULL DEFAULT (NOW() AT TIME ZONE 'UTC')
);
CREATE UNIQUE INDEX IF NOT EXISTS index_item_variants_on_item_brand_id_and_lower_name ON item_variants (item_brand_id, LOWER(name));
CREATE INDEX IF NOT EXISTS index_item_variants_on_item_brand_id ON item_variants (item_brand_id);
CREATE INDEX IF NOT EXISTS index_item_variants_on_user_id ON item_variants (user_id);
CREATE INDEX IF NOT EXISTS index_item_variants_on_user_id_and_item_brand_id ON item_variants (user_id, item_brand_id);

CREATE TABLE IF NOT EXISTS stock_transactions (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id),
  item_id BIGINT NOT NULL REFERENCES items(id),
  tx_type VARCHAR NOT NULL,
  input_qty NUMERIC(10, 2) NOT NULL,
  input_unit VARCHAR NOT NULL,
  unit_multiplier NUMERIC(10, 2) NOT NULL DEFAULT 1.0,
  base_qty_delta NUMERIC(10, 2) NOT NULL,
  stock_after NUMERIC(10, 2) NOT NULL,
  price_status VARCHAR NOT NULL DEFAULT 'not_applicable',
  total_price NUMERIC(10, 2),
  unit_price NUMERIC(10, 4),
  note TEXT,
  occurred_at TIMESTAMP(6) WITHOUT TIME ZONE NOT NULL,
  undone_at TIMESTAMP(6) WITHOUT TIME ZONE,
  created_at TIMESTAMP(6) WITHOUT TIME ZONE NOT NULL DEFAULT (NOW() AT TIME ZONE 'UTC'),
  updated_at TIMESTAMP(6) WITHOUT TIME ZONE NOT NULL DEFAULT (NOW() AT TIME ZONE 'UTC'),
  item_brand_id BIGINT REFERENCES item_brands(id) ON DELETE SET NULL,
  item_variant_id BIGINT REFERENCES item_variants(id) ON DELETE SET NULL,
  CONSTRAINT stock_transactions_variant_requires_brand CHECK (item_variant_id IS NULL OR item_brand_id IS NOT NULL),
  CONSTRAINT stock_transactions_known_price_present CHECK (price_status <> 'known' OR (total_price IS NOT NULL AND total_price >= 0)),
  CONSTRAINT stock_transactions_unknown_price_null CHECK (price_status <> 'unknown' OR (total_price IS NULL AND unit_price IS NULL)),
  CONSTRAINT stock_transactions_price_status_valid CHECK (price_status IN ('known', 'unknown', 'free', 'not_applicable')),
  CONSTRAINT stock_transactions_stock_after_non_negative CHECK (stock_after >= 0),
  CONSTRAINT stock_transactions_tx_type_valid CHECK (tx_type IN ('in', 'out', 'adjust'))
);
CREATE INDEX IF NOT EXISTS index_stock_transactions_on_item_brand_id ON stock_transactions (item_brand_id);
CREATE INDEX IF NOT EXISTS index_stock_transactions_on_item_id ON stock_transactions (item_id);
CREATE INDEX IF NOT EXISTS index_stock_transactions_on_item_id_and_occurred_at ON stock_transactions (item_id, occurred_at);
CREATE INDEX IF NOT EXISTS index_stock_transactions_on_item_variant_id ON stock_transactions (item_variant_id);
CREATE INDEX IF NOT EXISTS index_stock_transactions_on_user_id ON stock_transactions (user_id);
CREATE INDEX IF NOT EXISTS index_stock_transactions_on_user_id_and_undone_at ON stock_transactions (user_id, undone_at);
CREATE INDEX IF NOT EXISTS idx_on_user_id_tx_type_occurred_at_25d9ccd895 ON stock_transactions (user_id, tx_type, occurred_at);

CREATE TABLE IF NOT EXISTS alert_tasks (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id),
  source_type VARCHAR NOT NULL,
  source_id BIGINT NOT NULL,
  title VARCHAR NOT NULL,
  detail VARCHAR,
  status VARCHAR NOT NULL DEFAULT 'pending',
  snoozed_until DATE,
  notify_count INTEGER NOT NULL DEFAULT 0,
  last_notified_on DATE,
  resolved_at TIMESTAMP(6) WITHOUT TIME ZONE,
  created_at TIMESTAMP(6) WITHOUT TIME ZONE NOT NULL DEFAULT (NOW() AT TIME ZONE 'UTC'),
  updated_at TIMESTAMP(6) WITHOUT TIME ZONE NOT NULL DEFAULT (NOW() AT TIME ZONE 'UTC'),
  CONSTRAINT alert_tasks_notify_count_non_negative CHECK (notify_count >= 0),
  CONSTRAINT alert_tasks_source_type_valid CHECK (source_type IN ('low_stock', 'custom_reminder')),
  CONSTRAINT alert_tasks_status_valid CHECK (status IN ('pending', 'completed', 'dismissed'))
);
CREATE UNIQUE INDEX IF NOT EXISTS index_unique_pending_alert_tasks ON alert_tasks (user_id, source_type, source_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS index_alert_tasks_on_user_id ON alert_tasks (user_id);
CREATE INDEX IF NOT EXISTS index_alert_tasks_on_user_id_and_status_and_snoozed_until ON alert_tasks (user_id, status, snoozed_until);

CREATE TABLE IF NOT EXISTS custom_reminders (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id),
  title VARCHAR NOT NULL,
  note TEXT,
  recurrence VARCHAR NOT NULL DEFAULT 'once',
  next_due_date DATE NOT NULL,
  lead_days INTEGER NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP(6) WITHOUT TIME ZONE NOT NULL DEFAULT (NOW() AT TIME ZONE 'UTC'),
  updated_at TIMESTAMP(6) WITHOUT TIME ZONE NOT NULL DEFAULT (NOW() AT TIME ZONE 'UTC'),
  CONSTRAINT custom_reminders_lead_days_range CHECK (lead_days >= 0 AND lead_days <= 30),
  CONSTRAINT custom_reminders_recurrence_valid CHECK (recurrence IN ('once', 'weekly', 'monthly', 'yearly'))
);
CREATE INDEX IF NOT EXISTS index_custom_reminders_on_user_id ON custom_reminders (user_id);
CREATE INDEX IF NOT EXISTS index_custom_reminders_on_user_active_due ON custom_reminders (user_id, active, next_due_date);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id),
  endpoint TEXT NOT NULL,
  p256dh_key TEXT NOT NULL,
  auth_key TEXT NOT NULL,
  device_label VARCHAR,
  last_seen_at TIMESTAMP(6) WITHOUT TIME ZONE,
  created_at TIMESTAMP(6) WITHOUT TIME ZONE NOT NULL DEFAULT (NOW() AT TIME ZONE 'UTC'),
  updated_at TIMESTAMP(6) WITHOUT TIME ZONE NOT NULL DEFAULT (NOW() AT TIME ZONE 'UTC')
);
CREATE UNIQUE INDEX IF NOT EXISTS index_push_subscriptions_on_endpoint ON push_subscriptions (endpoint);
CREATE INDEX IF NOT EXISTS index_push_subscriptions_on_user_id ON push_subscriptions (user_id);
CREATE INDEX IF NOT EXISTS index_push_subscriptions_on_user_id_and_updated_at ON push_subscriptions (user_id, updated_at);

CREATE TABLE IF NOT EXISTS notification_logs (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id),
  push_subscription_id BIGINT REFERENCES push_subscriptions(id) ON DELETE SET NULL,
  dispatch_date DATE NOT NULL,
  dispatch_kind VARCHAR NOT NULL DEFAULT 'daily',
  task_count INTEGER NOT NULL DEFAULT 0,
  status VARCHAR NOT NULL,
  error_code VARCHAR,
  sent_at TIMESTAMP(6) WITHOUT TIME ZONE NOT NULL,
  created_at TIMESTAMP(6) WITHOUT TIME ZONE NOT NULL DEFAULT (NOW() AT TIME ZONE 'UTC'),
  updated_at TIMESTAMP(6) WITHOUT TIME ZONE NOT NULL DEFAULT (NOW() AT TIME ZONE 'UTC'),
  CONSTRAINT notification_logs_kind_valid CHECK (dispatch_kind IN ('daily', 'zero_stock', 'test')),
  CONSTRAINT notification_logs_status_valid CHECK (status IN ('sent', 'failed', 'skipped'))
);
CREATE INDEX IF NOT EXISTS index_notification_logs_on_push_subscription_id ON notification_logs (push_subscription_id);
CREATE INDEX IF NOT EXISTS index_notification_logs_on_user_id ON notification_logs (user_id);
CREATE INDEX IF NOT EXISTS index_notification_logs_on_user_kind_date_status ON notification_logs (user_id, dispatch_kind, dispatch_date, status);
