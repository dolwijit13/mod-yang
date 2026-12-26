export type StockStatus = "ok" | "low" | "out";
export type TxType = "in" | "out" | "adjust";
export type PriceStatus = "known" | "unknown" | "free" | "not_applicable";
export type StockInPriceStatus = "known" | "unknown" | "free";

export interface Category {
  id: number;
  name: string;
  sort_order: number;
  items_count?: number;
}

export interface ItemBrand {
  id: number;
  item_id: number;
  name: string;
}

export interface ItemVariant {
  id: number;
  item_brand_id: number;
  name: string;
}

export interface Item {
  id: number;
  category_id: number | null;
  category_name: string | null;
  name: string;
  base_unit: string;
  default_pack_unit: string | null;
  default_pack_size: number | null;
  current_stock: number;
  min_stock: number;
  stock_status: StockStatus;
  notes: string | null;
  archived_at: string | null;
  updated_at: string;
}

export interface ItemsMeta {
  total_active: number;
  low_stock_count: number;
  out_of_stock_count: number;
}

export interface ItemsResponse {
  items: Item[];
  meta: ItemsMeta;
}

export interface StockTransaction {
  id: number;
  item_id: number;
  item_name: string;
  base_unit: string;
  item_brand_id: number | null;
  brand_name: string | null;
  item_variant_id: number | null;
  variant_name: string | null;
  tx_type: TxType;
  input_qty: number;
  input_unit: string;
  unit_multiplier: number;
  base_qty_delta: number;
  stock_after: number;
  price_status: PriceStatus;
  total_price: number | null;
  unit_price: number | null;
  note: string | null;
  occurred_at: string;
  undone_at: string | null;
  undoable: boolean;
  created_at: string;
}

export interface StockMutationResponse {
  item: Item;
  transaction: StockTransaction;
  pending_checklist_count?: number;
}

export type AlertTaskStatus = "pending" | "completed" | "dismissed";
export type ReminderRecurrence = "once" | "weekly" | "monthly" | "yearly";

export interface CustomReminder {
  id: number;
  title: string;
  note: string | null;
  recurrence: ReminderRecurrence;
  next_due_date: string;
  lead_days: number;
  trigger_date: string;
  active: boolean;
  is_due: boolean;
  created_at: string;
  updated_at: string;
}

export interface CustomRemindersResponse {
  reminders: CustomReminder[];
  meta: {
    active_count: number;
    due_count: number;
    total_count: number;
  };
}

export interface AlertTask {
  id: number;
  source_type: "low_stock" | "custom_reminder";
  source_id: number;
  title: string;
  detail: string | null;
  status: AlertTaskStatus;
  snoozed: boolean;
  snoozed_until: string | null;
  notify_count: number;
  last_notified_on: string | null;
  resolved_at: string | null;
  created_at: string;
  item: Item | null;
  reminder: CustomReminder | null;
}

export interface ChecklistResponse {
  pending: AlertTask[];
  snoozed: AlertTask[];
  meta: {
    pending_count: number;
    snoozed_count: number;
    total_open: number;
  };
}

export interface PushSubscriptionInfo {
  id: number;
  device_label: string | null;
  endpoint_host: string | null;
  last_seen_at: string | null;
  created_at: string;
}
