"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/client-api";
import { notifyChecklistChanged } from "@/lib/push-utils";
import type {
  Category,
  Item,
  ItemsMeta,
  ItemsResponse,
  StockMutationResponse,
} from "@/lib/types";
import { ItemCard } from "./ItemCard";
import { ItemDetailSheet } from "./ItemDetailSheet";
import { ItemFormSheet } from "./ItemFormSheet";
import { StockInSheet } from "./StockInSheet";

interface StockWorkspaceProps {
  initialItems: Item[];
  initialMeta: ItemsMeta;
  initialCategories: Category[];
}

interface SnackbarState {
  message: string;
  undoTxId?: number;
}

type FilterMode = "all" | "low" | "archived" | number;

export function StockWorkspace({
  initialItems,
  initialMeta,
  initialCategories,
}: StockWorkspaceProps) {
  const [items, setItems] = useState<Item[]>(initialItems);
  const [meta, setMeta] = useState<ItemsMeta>(initialMeta);
  const [categories, setCategories] = useState<Category[]>(initialCategories);

  const [filter, setFilter] = useState<FilterMode>("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [busyItemId, setBusyItemId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [editingItem, setEditingItem] = useState<Item | null>(null);
  const [restockingItem, setRestockingItem] = useState<Item | null>(null);
  const [detailItem, setDetailItem] = useState<Item | null>(null);
  const [snackbar, setSnackbar] = useState<SnackbarState | null>(null);

  const snackbarTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const didMountRef = useRef(false);

  const showSnackbar = useCallback((next: SnackbarState) => {
    if (snackbarTimerRef.current) clearTimeout(snackbarTimerRef.current);
    setSnackbar(next);
    snackbarTimerRef.current = setTimeout(() => {
      setSnackbar(null);
    }, 5000);
  }, []);

  useEffect(() => {
    return () => {
      if (snackbarTimerRef.current) clearTimeout(snackbarTimerRef.current);
    };
  }, []);

  const fetchItems = useCallback(async (nextFilter: FilterMode, query: string) => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (nextFilter === "low") params.set("low_stock", "true");
    if (nextFilter === "archived") params.set("archived", "true");
    if (typeof nextFilter === "number") params.set("category_id", String(nextFilter));
    if (query.trim()) params.set("q", query.trim());

    try {
      const qs = params.toString();
      const response = await apiFetch(`/api/v1/items${qs ? `?${qs}` : ""}`);
      if (!response.ok) {
        setError("โหลดรายการไม่สำเร็จ");
        return;
      }
      const data = (await response.json()) as ItemsResponse;
      setItems(data.items);
      setMeta(data.meta);
    } catch {
      setError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshCategories = useCallback(async () => {
    try {
      const res = await apiFetch("/api/v1/categories");
      if (!res.ok) return;
      const body = (await res.json()) as { categories: Category[] };
      setCategories(body.categories);
    } catch {
      // Ignore background refresh error
    }
  }, []);

  // Re-fetch when filter or search changes (skip very first mount since SSR supplied initial data)
  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }

    const timer = setTimeout(() => {
      void fetchItems(filter, search);
    }, 200);

    return () => clearTimeout(timer);
  }, [filter, search, fetchItems]);

  async function handleConsumeOne(item: Item) {
    setBusyItemId(item.id);
    setError(null);

    try {
      const response = await apiFetch(`/api/v1/items/${item.id}/stock_out`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input_qty: 1 }),
      });

      const body = (await response.json()) as Partial<StockMutationResponse> & {
        error?: { message?: string };
      };

      if (!response.ok || !body.item || !body.transaction) {
        setError(body.error?.message || "ตัดสต็อกไม่สำเร็จ");
        return;
      }

      await fetchItems(filter, search);
      notifyChecklistChanged();
      showSnackbar({
        message: `ตัด ${body.item.name} -1 ${body.item.base_unit}`,
        undoTxId: body.transaction.id,
      });
    } catch {
      setError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
    } finally {
      setBusyItemId(null);
    }
  }

  async function handleUndoFromSnackbar(txId: number) {
    if (snackbarTimerRef.current) clearTimeout(snackbarTimerRef.current);
    setSnackbar(null);

    try {
      const response = await apiFetch(`/api/v1/stock_transactions/${txId}/undo`, {
        method: "POST",
      });
      if (!response.ok) {
        setError("ย้อนรายการไม่สำเร็จ");
        return;
      }
      await fetchItems(filter, search);
      notifyChecklistChanged();
      showSnackbar({ message: "ย้อนรายการแล้ว" });
    } catch {
      setError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--ink)]">
            ของใช้ในบ้าน
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
            <span>ทั้งหมด {meta.total_active} รายการ</span>
            {meta.low_stock_count > 0 && (
              <button
                type="button"
                onClick={() => setFilter(filter === "low" ? "all" : "low")}
                className="rounded-md bg-[var(--alert-soft)] px-2 py-0.5 font-semibold text-[var(--alert)]"
              >
                ใกล้หมด/หมด {meta.low_stock_count}
              </button>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingItem(null);
            setShowForm(true);
          }}
          className="shrink-0 rounded-xl bg-[var(--accent)] px-3.5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-hover)]"
        >
          + เพิ่มของ
        </button>
      </div>

      <input
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="ค้นหาชื่อของใช้หรือหมายเหตุ..."
        className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
      />

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {(
          [
            { key: "all" as FilterMode, label: "ทั้งหมด" },
            { key: "low" as FilterMode, label: `ใกล้หมด (${meta.low_stock_count})` },
            ...categories.map((cat) => ({
              key: cat.id as FilterMode,
              label: cat.name,
            })),
            { key: "archived" as FilterMode, label: "เก็บถาวร" },
          ]
        ).map((chip) => {
          const active = filter === chip.key;
          return (
            <button
              key={String(chip.key)}
              type="button"
              onClick={() => setFilter(chip.key)}
              className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]"
              }`}
            >
              {chip.label}
            </button>
          );
        })}
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-[var(--alert-soft)] px-3 py-2 text-xs text-[var(--alert)]">
          {error}
        </p>
      )}

      {loading && items.length === 0 ? (
        <p className="py-10 text-center text-sm text-[var(--muted)]">กำลังโหลด...</p>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-5 py-10 text-center">
          <p className="text-sm font-semibold text-[var(--ink)]">
            {filter === "low"
              ? "ไม่มีของที่ใกล้หมดตอนนี้"
              : filter === "archived"
                ? "ยังไม่มีรายการที่เก็บถาวร"
                : "ยังไม่มีของใช้ในรายการ"}
          </p>
          <p className="mt-1 text-xs text-[var(--muted)]">
            {filter === "all" && !search
              ? "เริ่มเพิ่มของใช้ประจำบ้าน เช่น สบู่ ทิชชู่ น้ำยาล้างจาน"
              : "ลองเปลี่ยนตัวกรองหรือคำค้นหา"}
          </p>
          {filter === "all" && !search && (
            <button
              type="button"
              onClick={() => {
                setEditingItem(null);
                setShowForm(true);
              }}
              className="mt-4 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-xs font-semibold text-white"
            >
              + เพิ่มของชิ้นแรก
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((item) => (
            <ItemCard
              key={item.id}
              item={item}
              busy={busyItemId === item.id}
              onSelect={(selected) => setDetailItem(selected)}
              onRestock={(selected) => setRestockingItem(selected)}
              onConsumeOne={(selected) => void handleConsumeOne(selected)}
            />
          ))}
        </div>
      )}

      {showForm && (
        <ItemFormSheet
          categories={categories}
          editingItem={editingItem}
          onClose={() => {
            setShowForm(false);
            setEditingItem(null);
          }}
          onSaved={(saved) => {
            setShowForm(false);
            setEditingItem(null);
            if (detailItem && detailItem.id === saved.id) {
              setDetailItem(saved);
            }
            void fetchItems(filter, search);
            void refreshCategories();
            notifyChecklistChanged();
            showSnackbar({
              message: editingItem ? `แก้ไข ${saved.name} แล้ว` : `เพิ่ม ${saved.name} แล้ว`,
            });
          }}
          onRestockedExisting={(result) => {
            setShowForm(false);
            setEditingItem(null);
            if (detailItem && detailItem.id === result.item.id) {
              setDetailItem(result.item);
            }
            void fetchItems(filter, search);
            void refreshCategories();
            notifyChecklistChanged();
            showSnackbar({
              message: `เติม ${result.item.name} +${result.transaction.base_qty_delta} ${result.item.base_unit}`,
              undoTxId: result.transaction.id,
            });
          }}
        />
      )}

      {restockingItem && (
        <StockInSheet
          item={restockingItem}
          onClose={() => setRestockingItem(null)}
          onCompleted={(result) => {
            setRestockingItem(null);
            if (detailItem && detailItem.id === result.item.id) {
              setDetailItem(result.item);
            }
            void fetchItems(filter, search);
            notifyChecklistChanged();
            showSnackbar({
              message: `เติม ${result.item.name} +${result.transaction.base_qty_delta} ${result.item.base_unit}`,
              undoTxId: result.transaction.id,
            });
          }}
        />
      )}

      {detailItem && !restockingItem && !showForm && (
        <ItemDetailSheet
          item={detailItem}
          onClose={() => setDetailItem(null)}
          onEdit={(selected) => {
            setEditingItem(selected);
            setShowForm(true);
          }}
          onRestock={(selected) => setRestockingItem(selected)}
          onChanged={(_updated, msg) => {
            void fetchItems(filter, search);
            void refreshCategories();
            notifyChecklistChanged();
            if (msg) showSnackbar({ message: msg });
          }}
        />
      )}

      {snackbar && (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 z-30 flex w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 items-center justify-between gap-3 rounded-xl bg-[var(--ink)] px-4 py-3 text-xs text-white"
        >
          <span className="truncate">{snackbar.message}</span>
          {snackbar.undoTxId && (
            <button
              type="button"
              onClick={() => void handleUndoFromSnackbar(snackbar.undoTxId!)}
              className="shrink-0 font-semibold text-[#A7E3C3] underline-offset-2 hover:underline"
            >
              Undo
            </button>
          )}
        </div>
      )}
    </section>
  );
}
