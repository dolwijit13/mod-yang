import type { UserProfile } from "@/lib/backend";
import type {
  AlertTask,
  Category,
  CustomReminder,
  Item,
  ItemBrand,
  ItemVariant,
  PushSubscriptionInfo,
  ReminderRecurrence,
  StockStatus,
  StockTransaction,
  TxType,
  PriceStatus,
  AlertTaskStatus,
} from "@/lib/types";
import type {
  AlertTaskRow,
  CategoryRow,
  CustomReminderRow,
  ItemBrandRow,
  ItemRow,
  ItemVariantRow,
  PushSubscriptionRow,
  StockTransactionRow,
  UserRow,
} from "./db/schema";
import { toNullableNumber, toNumber } from "./numbers";
import { addDaysToIsoDate, toIso8601 } from "./time";

export function serializeUserProfile(user: UserRow): UserProfile {
  return {
    id: user.id,
    email: user.email,
    name: user.name ?? null,
    avatar_url: user.avatar_url ?? null,
    timezone: user.timezone,
    daily_notify_time: user.daily_notify_time,
    notify_on_zero: user.notify_on_zero,
  };
}

export function serializeCategory(
  category: CategoryRow,
  itemsCount?: number
): Category {
  const payload: Category = {
    id: category.id,
    name: category.name,
    sort_order: category.sort_order,
  };
  if (itemsCount !== undefined) {
    payload.items_count = itemsCount;
  }
  return payload;
}

export function computeStockStatus(currentStock: number, minStock: number): StockStatus {
  if (currentStock <= 0) return "out";
  if (currentStock <= minStock) return "low";
  return "ok";
}

export function serializeItem(item: ItemRow, categoryName: string | null): Item {
  const currentStock = toNumber(item.current_stock);
  const minStock = toNumber(item.min_stock);
  return {
    id: item.id,
    category_id: item.category_id ?? null,
    category_name: categoryName,
    name: item.name,
    base_unit: item.base_unit,
    default_pack_unit: item.default_pack_unit ?? null,
    default_pack_size: toNullableNumber(item.default_pack_size),
    current_stock: currentStock,
    min_stock: minStock,
    stock_status: computeStockStatus(currentStock, minStock),
    notes: item.notes ?? null,
    archived_at: item.archived_at ? toIso8601(item.archived_at) : null,
    updated_at: toIso8601(item.updated_at),
  };
}

export function serializeItemBrand(brand: ItemBrandRow): ItemBrand {
  return {
    id: brand.id,
    item_id: brand.item_id,
    name: brand.name,
  };
}

export function serializeItemVariant(variant: ItemVariantRow): ItemVariant {
  return {
    id: variant.id,
    item_brand_id: variant.item_brand_id,
    name: variant.name,
  };
}

export function serializeStockTransaction(
  tx: StockTransactionRow,
  meta: {
    itemName: string;
    baseUnit: string;
    brandName: string | null;
    variantName: string | null;
    undoable: boolean;
  }
): StockTransaction {
  return {
    id: tx.id,
    item_id: tx.item_id,
    item_name: meta.itemName,
    base_unit: meta.baseUnit,
    item_brand_id: tx.item_brand_id ?? null,
    brand_name: meta.brandName,
    item_variant_id: tx.item_variant_id ?? null,
    variant_name: meta.variantName,
    tx_type: tx.tx_type as TxType,
    input_qty: toNumber(tx.input_qty),
    input_unit: tx.input_unit,
    unit_multiplier: toNumber(tx.unit_multiplier),
    base_qty_delta: toNumber(tx.base_qty_delta),
    stock_after: toNumber(tx.stock_after),
    price_status: tx.price_status as PriceStatus,
    total_price: toNullableNumber(tx.total_price),
    unit_price: toNullableNumber(tx.unit_price),
    note: tx.note ?? null,
    occurred_at: toIso8601(tx.occurred_at),
    undone_at: tx.undone_at ? toIso8601(tx.undone_at) : null,
    undoable: meta.undoable,
    created_at: toIso8601(tx.created_at),
  };
}

export function reminderTriggerDate(reminder: Pick<CustomReminderRow, "next_due_date" | "lead_days">): string {
  return addDaysToIsoDate(reminder.next_due_date, -reminder.lead_days);
}

export function isReminderDueOn(
  reminder: Pick<CustomReminderRow, "active" | "next_due_date" | "lead_days">,
  referenceDate: string
): boolean {
  return reminder.active && reminderTriggerDate(reminder) <= referenceDate;
}

export function serializeCustomReminder(
  reminder: CustomReminderRow,
  referenceDate: string
): CustomReminder {
  const triggerDate = reminderTriggerDate(reminder);
  return {
    id: reminder.id,
    title: reminder.title,
    note: reminder.note ?? null,
    recurrence: reminder.recurrence as ReminderRecurrence,
    next_due_date: reminder.next_due_date,
    lead_days: reminder.lead_days,
    trigger_date: triggerDate,
    active: reminder.active,
    is_due: reminder.active && triggerDate <= referenceDate,
    created_at: toIso8601(reminder.created_at),
    updated_at: toIso8601(reminder.updated_at),
  };
}

export function isAlertTaskSnoozed(
  task: Pick<AlertTaskRow, "status" | "snoozed_until">,
  referenceDate: string
): boolean {
  return (
    task.status === "pending" &&
    task.snoozed_until !== null &&
    task.snoozed_until > referenceDate
  );
}

export function serializeAlertTask(
  task: AlertTaskRow,
  options: {
    item?: Item | null;
    reminder?: CustomReminder | null;
    referenceDate: string;
  }
): AlertTask {
  return {
    id: task.id,
    source_type: task.source_type as "low_stock" | "custom_reminder",
    source_id: task.source_id,
    title: task.title,
    detail: task.detail ?? null,
    status: task.status as AlertTaskStatus,
    snoozed: isAlertTaskSnoozed(task, options.referenceDate),
    snoozed_until: task.snoozed_until ?? null,
    notify_count: task.notify_count,
    last_notified_on: task.last_notified_on ?? null,
    resolved_at: task.resolved_at ? toIso8601(task.resolved_at) : null,
    created_at: toIso8601(task.created_at),
    item: options.item ?? null,
    reminder: options.reminder ?? null,
  };
}

export function serializePushSubscription(sub: PushSubscriptionRow): PushSubscriptionInfo {
  let endpointHost: string | null = null;
  try {
    endpointHost = new URL(sub.endpoint).host || null;
  } catch {
    endpointHost = null;
  }

  return {
    id: sub.id,
    device_label: sub.device_label ?? null,
    endpoint_host: endpointHost,
    last_seen_at: sub.last_seen_at ? toIso8601(sub.last_seen_at) : null,
    created_at: toIso8601(sub.created_at),
  };
}
