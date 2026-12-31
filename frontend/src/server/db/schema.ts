import { sql } from "drizzle-orm";
import {
  bigint,
  bigserial,
  boolean,
  check,
  date,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";

export const users = pgTable(
  "users",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    email: varchar("email").notNull(),
    google_sub: varchar("google_sub").notNull(),
    name: varchar("name"),
    avatar_url: varchar("avatar_url"),
    timezone: varchar("timezone").notNull().default("Asia/Bangkok"),
    daily_notify_time: varchar("daily_notify_time").notNull().default("09:00"),
    notify_on_zero: boolean("notify_on_zero").notNull().default(false),
    created_at: timestamp("created_at", { mode: "date", withTimezone: false, precision: 6 })
      .notNull()
      .$defaultFn(() => new Date()),
    updated_at: timestamp("updated_at", { mode: "date", withTimezone: false, precision: 6 })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("index_users_on_email").on(table.email),
    uniqueIndex("index_users_on_lower_email").on(sql`lower((${table.email})::text)`),
    uniqueIndex("index_users_on_google_sub").on(table.google_sub),
  ]
);

export const sessions = pgTable(
  "sessions",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    user_id: bigint("user_id", { mode: "number" })
      .notNull()
      .references(() => users.id),
    token_digest: varchar("token_digest").notNull(),
    expires_at: timestamp("expires_at", { mode: "date", withTimezone: false, precision: 6 }).notNull(),
    absolute_expires_at: timestamp("absolute_expires_at", {
      mode: "date",
      withTimezone: false,
      precision: 6,
    }).notNull(),
    last_used_at: timestamp("last_used_at", { mode: "date", withTimezone: false, precision: 6 }),
    revoked_at: timestamp("revoked_at", { mode: "date", withTimezone: false, precision: 6 }),
    user_agent: varchar("user_agent"),
    created_at: timestamp("created_at", { mode: "date", withTimezone: false, precision: 6 })
      .notNull()
      .$defaultFn(() => new Date()),
    updated_at: timestamp("updated_at", { mode: "date", withTimezone: false, precision: 6 })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("index_sessions_on_token_digest").on(table.token_digest),
    index("index_sessions_on_user_id").on(table.user_id),
    index("index_sessions_on_user_id_and_revoked_at").on(table.user_id, table.revoked_at),
  ]
);

export const categories = pgTable(
  "categories",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    user_id: bigint("user_id", { mode: "number" })
      .notNull()
      .references(() => users.id),
    name: varchar("name").notNull(),
    sort_order: integer("sort_order").notNull().default(0),
    created_at: timestamp("created_at", { mode: "date", withTimezone: false, precision: 6 })
      .notNull()
      .$defaultFn(() => new Date()),
    updated_at: timestamp("updated_at", { mode: "date", withTimezone: false, precision: 6 })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("index_categories_on_user_id_and_lower_name").on(
      table.user_id,
      sql`lower((${table.name})::text)`
    ),
    index("index_categories_on_user_id").on(table.user_id),
    index("index_categories_on_user_id_and_sort_order").on(table.user_id, table.sort_order),
  ]
);

export const items = pgTable(
  "items",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    user_id: bigint("user_id", { mode: "number" })
      .notNull()
      .references(() => users.id),
    category_id: bigint("category_id", { mode: "number" }).references(() => categories.id, {
      onDelete: "set null",
    }),
    name: varchar("name").notNull(),
    base_unit: varchar("base_unit").notNull().default("ชิ้น"),
    default_pack_unit: varchar("default_pack_unit"),
    default_pack_size: numeric("default_pack_size", { precision: 10, scale: 2 }),
    current_stock: numeric("current_stock", { precision: 10, scale: 2 }).notNull().default("0.0"),
    min_stock: numeric("min_stock", { precision: 10, scale: 2 }).notNull().default("1.0"),
    notes: text("notes"),
    archived_at: timestamp("archived_at", { mode: "date", withTimezone: false, precision: 6 }),
    created_at: timestamp("created_at", { mode: "date", withTimezone: false, precision: 6 })
      .notNull()
      .$defaultFn(() => new Date()),
    updated_at: timestamp("updated_at", { mode: "date", withTimezone: false, precision: 6 })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("index_items_on_user_id_and_lower_name").on(
      table.user_id,
      sql`lower((${table.name})::text)`
    ),
    index("index_items_on_category_id").on(table.category_id),
    index("index_items_on_user_id").on(table.user_id),
    index("index_items_on_user_id_and_archived_at").on(table.user_id, table.archived_at),
    index("index_items_on_user_id_and_category_id").on(table.user_id, table.category_id),
    check("items_current_stock_non_negative", sql`${table.current_stock} >= 0`),
    check(
      "items_default_pack_size_positive",
      sql`${table.default_pack_size} IS NULL OR ${table.default_pack_size} > 0`
    ),
    check("items_min_stock_non_negative", sql`${table.min_stock} >= 0`),
  ]
);

export const itemBrands = pgTable(
  "item_brands",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    user_id: bigint("user_id", { mode: "number" })
      .notNull()
      .references(() => users.id),
    item_id: bigint("item_id", { mode: "number" })
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    name: varchar("name").notNull(),
    created_at: timestamp("created_at", { mode: "date", withTimezone: false, precision: 6 })
      .notNull()
      .$defaultFn(() => new Date()),
    updated_at: timestamp("updated_at", { mode: "date", withTimezone: false, precision: 6 })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("index_item_brands_on_item_id_and_lower_name").on(
      table.item_id,
      sql`lower((${table.name})::text)`
    ),
    index("index_item_brands_on_item_id").on(table.item_id),
    index("index_item_brands_on_user_id").on(table.user_id),
    index("index_item_brands_on_user_id_and_item_id").on(table.user_id, table.item_id),
  ]
);

export const itemVariants = pgTable(
  "item_variants",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    user_id: bigint("user_id", { mode: "number" })
      .notNull()
      .references(() => users.id),
    item_brand_id: bigint("item_brand_id", { mode: "number" })
      .notNull()
      .references(() => itemBrands.id, { onDelete: "cascade" }),
    name: varchar("name").notNull(),
    created_at: timestamp("created_at", { mode: "date", withTimezone: false, precision: 6 })
      .notNull()
      .$defaultFn(() => new Date()),
    updated_at: timestamp("updated_at", { mode: "date", withTimezone: false, precision: 6 })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("index_item_variants_on_item_brand_id_and_lower_name").on(
      table.item_brand_id,
      sql`lower((${table.name})::text)`
    ),
    index("index_item_variants_on_item_brand_id").on(table.item_brand_id),
    index("index_item_variants_on_user_id").on(table.user_id),
    index("index_item_variants_on_user_id_and_item_brand_id").on(
      table.user_id,
      table.item_brand_id
    ),
  ]
);

export const stockTransactions = pgTable(
  "stock_transactions",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    user_id: bigint("user_id", { mode: "number" })
      .notNull()
      .references(() => users.id),
    item_id: bigint("item_id", { mode: "number" })
      .notNull()
      .references(() => items.id),
    tx_type: varchar("tx_type").notNull(),
    input_qty: numeric("input_qty", { precision: 10, scale: 2 }).notNull(),
    input_unit: varchar("input_unit").notNull(),
    unit_multiplier: numeric("unit_multiplier", { precision: 10, scale: 2 })
      .notNull()
      .default("1.0"),
    base_qty_delta: numeric("base_qty_delta", { precision: 10, scale: 2 }).notNull(),
    stock_after: numeric("stock_after", { precision: 10, scale: 2 }).notNull(),
    price_status: varchar("price_status").notNull().default("not_applicable"),
    total_price: numeric("total_price", { precision: 10, scale: 2 }),
    unit_price: numeric("unit_price", { precision: 10, scale: 4 }),
    note: text("note"),
    occurred_at: timestamp("occurred_at", {
      mode: "date",
      withTimezone: false,
      precision: 6,
    }).notNull(),
    undone_at: timestamp("undone_at", { mode: "date", withTimezone: false, precision: 6 }),
    created_at: timestamp("created_at", { mode: "date", withTimezone: false, precision: 6 })
      .notNull()
      .$defaultFn(() => new Date()),
    updated_at: timestamp("updated_at", { mode: "date", withTimezone: false, precision: 6 })
      .notNull()
      .$defaultFn(() => new Date()),
    item_brand_id: bigint("item_brand_id", { mode: "number" }).references(() => itemBrands.id, {
      onDelete: "set null",
    }),
    item_variant_id: bigint("item_variant_id", { mode: "number" }).references(
      () => itemVariants.id,
      { onDelete: "set null" }
    ),
  },
  (table) => [
    index("index_stock_transactions_on_item_brand_id").on(table.item_brand_id),
    index("index_stock_transactions_on_item_id").on(table.item_id),
    index("index_stock_transactions_on_item_id_and_occurred_at").on(
      table.item_id,
      table.occurred_at
    ),
    index("index_stock_transactions_on_item_variant_id").on(table.item_variant_id),
    index("index_stock_transactions_on_user_id").on(table.user_id),
    index("index_stock_transactions_on_user_id_and_undone_at").on(table.user_id, table.undone_at),
    index("idx_on_user_id_tx_type_occurred_at_25d9ccd895").on(
      table.user_id,
      table.tx_type,
      table.occurred_at
    ),
  ]
);

export const alertTasks = pgTable(
  "alert_tasks",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    user_id: bigint("user_id", { mode: "number" })
      .notNull()
      .references(() => users.id),
    source_type: varchar("source_type").notNull(),
    source_id: bigint("source_id", { mode: "number" }).notNull(),
    title: varchar("title").notNull(),
    detail: varchar("detail"),
    status: varchar("status").notNull().default("pending"),
    snoozed_until: date("snoozed_until", { mode: "string" }),
    notify_count: integer("notify_count").notNull().default(0),
    last_notified_on: date("last_notified_on", { mode: "string" }),
    resolved_at: timestamp("resolved_at", { mode: "date", withTimezone: false, precision: 6 }),
    created_at: timestamp("created_at", { mode: "date", withTimezone: false, precision: 6 })
      .notNull()
      .$defaultFn(() => new Date()),
    updated_at: timestamp("updated_at", { mode: "date", withTimezone: false, precision: 6 })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("index_unique_pending_alert_tasks")
      .on(table.user_id, table.source_type, table.source_id)
      .where(sql`(${table.status})::text = 'pending'::text`),
    index("index_alert_tasks_on_user_id").on(table.user_id),
    index("index_alert_tasks_on_user_id_and_status_and_snoozed_until").on(
      table.user_id,
      table.status,
      table.snoozed_until
    ),
  ]
);

export const customReminders = pgTable(
  "custom_reminders",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    user_id: bigint("user_id", { mode: "number" })
      .notNull()
      .references(() => users.id),
    title: varchar("title").notNull(),
    note: text("note"),
    recurrence: varchar("recurrence").notNull().default("once"),
    next_due_date: date("next_due_date", { mode: "string" }).notNull(),
    lead_days: integer("lead_days").notNull().default(0),
    active: boolean("active").notNull().default(true),
    created_at: timestamp("created_at", { mode: "date", withTimezone: false, precision: 6 })
      .notNull()
      .$defaultFn(() => new Date()),
    updated_at: timestamp("updated_at", { mode: "date", withTimezone: false, precision: 6 })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    index("index_custom_reminders_on_user_id").on(table.user_id),
    index("index_custom_reminders_on_user_active_due").on(
      table.user_id,
      table.active,
      table.next_due_date
    ),
  ]
);

export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    user_id: bigint("user_id", { mode: "number" })
      .notNull()
      .references(() => users.id),
    endpoint: text("endpoint").notNull(),
    p256dh_key: text("p256dh_key").notNull(),
    auth_key: text("auth_key").notNull(),
    device_label: varchar("device_label"),
    last_seen_at: timestamp("last_seen_at", { mode: "date", withTimezone: false, precision: 6 }),
    created_at: timestamp("created_at", { mode: "date", withTimezone: false, precision: 6 })
      .notNull()
      .$defaultFn(() => new Date()),
    updated_at: timestamp("updated_at", { mode: "date", withTimezone: false, precision: 6 })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("index_push_subscriptions_on_endpoint").on(table.endpoint),
    index("index_push_subscriptions_on_user_id").on(table.user_id),
    index("index_push_subscriptions_on_user_id_and_updated_at").on(table.user_id, table.updated_at),
  ]
);

export const notificationLogs = pgTable(
  "notification_logs",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    user_id: bigint("user_id", { mode: "number" })
      .notNull()
      .references(() => users.id),
    push_subscription_id: bigint("push_subscription_id", { mode: "number" }).references(
      () => pushSubscriptions.id,
      { onDelete: "set null" }
    ),
    dispatch_date: date("dispatch_date", { mode: "string" }).notNull(),
    dispatch_kind: varchar("dispatch_kind").notNull().default("daily"),
    task_count: integer("task_count").notNull().default(0),
    status: varchar("status").notNull(),
    error_code: varchar("error_code"),
    sent_at: timestamp("sent_at", { mode: "date", withTimezone: false, precision: 6 }).notNull(),
    created_at: timestamp("created_at", { mode: "date", withTimezone: false, precision: 6 })
      .notNull()
      .$defaultFn(() => new Date()),
    updated_at: timestamp("updated_at", { mode: "date", withTimezone: false, precision: 6 })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    index("index_notification_logs_on_push_subscription_id").on(table.push_subscription_id),
    index("index_notification_logs_on_user_id").on(table.user_id),
    index("index_notification_logs_on_user_kind_date_status").on(
      table.user_id,
      table.dispatch_kind,
      table.dispatch_date,
      table.status
    ),
  ]
);

export type UserRow = typeof users.$inferSelect;
export type SessionRow = typeof sessions.$inferSelect;
export type CategoryRow = typeof categories.$inferSelect;
export type ItemRow = typeof items.$inferSelect;
export type ItemBrandRow = typeof itemBrands.$inferSelect;
export type ItemVariantRow = typeof itemVariants.$inferSelect;
export type StockTransactionRow = typeof stockTransactions.$inferSelect;
export type AlertTaskRow = typeof alertTasks.$inferSelect;
export type CustomReminderRow = typeof customReminders.$inferSelect;
export type PushSubscriptionRow = typeof pushSubscriptions.$inferSelect;
export type NotificationLogRow = typeof notificationLogs.$inferSelect;
