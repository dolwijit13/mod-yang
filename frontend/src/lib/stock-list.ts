import type { Item, ItemsMeta, StockStatus } from "./types";

export type StockFilterMode = "all" | "low" | "archived" | number;

const STATUS_RANK: Record<StockStatus, number> = {
  out: 0,
  low: 1,
  ok: 2,
};

export function computeStockStatus(
  currentStock: number,
  minStock: number
): StockStatus {
  if (currentStock <= 0) return "out";
  if (currentStock <= minStock) return "low";
  return "ok";
}

export function computeItemsMeta(activeItems: Item[]): ItemsMeta {
  let lowStockCount = 0;
  let outOfStockCount = 0;
  for (const item of activeItems) {
    if (item.current_stock <= 0) {
      outOfStockCount += 1;
      lowStockCount += 1;
    } else if (item.current_stock <= item.min_stock) {
      lowStockCount += 1;
    }
  }
  return {
    total_active: activeItems.length,
    low_stock_count: lowStockCount,
    out_of_stock_count: outOfStockCount,
  };
}

export function sortItemsForList(items: Item[]): Item[] {
  return [...items].sort((a, b) => {
    const rankDiff = STATUS_RANK[a.stock_status] - STATUS_RANK[b.stock_status];
    if (rankDiff !== 0) return rankDiff;
    return a.name.localeCompare(b.name, "th");
  });
}

export function upsertActiveItem(activeItems: Item[], updated: Item): Item[] {
  const withoutTarget = activeItems.filter((item) => item.id !== updated.id);
  if (updated.archived_at !== null) {
    return sortItemsForList(withoutTarget);
  }
  return sortItemsForList([...withoutTarget, updated]);
}

export function filterVisibleItems(
  items: Item[],
  filter: StockFilterMode,
  search: string
): Item[] {
  const query = search.trim().toLowerCase();
  return items.filter((item) => {
    if (filter === "low" && item.current_stock > item.min_stock) return false;
    if (typeof filter === "number" && item.category_id !== filter) return false;
    if (query) {
      const nameHit = item.name.toLowerCase().includes(query);
      const noteHit = (item.notes ?? "").toLowerCase().includes(query);
      if (!nameHit && !noteHit) return false;
    }
    return true;
  });
}
