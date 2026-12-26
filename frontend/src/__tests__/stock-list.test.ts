import { describe, expect, it } from "vitest";
import {
  computeItemsMeta,
  computeStockStatus,
  filterVisibleItems,
  upsertActiveItem,
} from "@/lib/stock-list";
import type { Item } from "@/lib/types";

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 1,
    category_id: 10,
    category_name: "ห้องน้ำ",
    name: "สบู่",
    base_unit: "ขวด",
    default_pack_unit: null,
    default_pack_size: null,
    current_stock: 3,
    min_stock: 1,
    stock_status: "ok",
    notes: null,
    archived_at: null,
    updated_at: "2026-12-27T00:00:00Z",
    ...overrides,
  };
}

describe("stock-list helpers", () => {
  it("computes stock status and meta counts accurately", () => {
    expect(computeStockStatus(0, 1)).toBe("out");
    expect(computeStockStatus(1, 1)).toBe("low");
    expect(computeStockStatus(2, 1)).toBe("ok");

    const list = [
      makeItem({ id: 1, current_stock: 0, stock_status: "out" }),
      makeItem({ id: 2, current_stock: 1, min_stock: 2, stock_status: "low" }),
      makeItem({ id: 3, current_stock: 5, min_stock: 1, stock_status: "ok" }),
    ];
    expect(computeItemsMeta(list)).toEqual({
      total_active: 3,
      low_stock_count: 2,
      out_of_stock_count: 1,
    });
  });

  it("upserts, removes archived items, and sorts out -> low -> ok", () => {
    const initial = [
      makeItem({ id: 1, name: "สบู่", current_stock: 5, stock_status: "ok" }),
      makeItem({ id: 2, name: "ทิชชู่", current_stock: 2, min_stock: 1, stock_status: "ok" }),
    ];

    const decremented = upsertActiveItem(
      initial,
      makeItem({ id: 2, name: "ทิชชู่", current_stock: 0, min_stock: 1, stock_status: "out" })
    );
    expect(decremented.map((i) => i.id)).toEqual([2, 1]);

    const afterArchive = upsertActiveItem(
      decremented,
      makeItem({ id: 1, archived_at: "2026-12-27T00:00:00Z" })
    );
    expect(afterArchive.map((i) => i.id)).toEqual([2]);
  });

  it("filters by low stock, category, and search query in memory", () => {
    const items = [
      makeItem({ id: 1, category_id: 10, name: "สบู่", notes: "กลิ่นมิ้นท์", current_stock: 1, stock_status: "low" }),
      makeItem({ id: 2, category_id: 20, name: "น้ำยาล้างจาน", current_stock: 5, stock_status: "ok" }),
    ];
    expect(filterVisibleItems(items, "low", "").map((i) => i.id)).toEqual([1]);
    expect(filterVisibleItems(items, 20, "").map((i) => i.id)).toEqual([2]);
    expect(filterVisibleItems(items, "all", "มิ้นท์").map((i) => i.id)).toEqual([1]);
  });
});
