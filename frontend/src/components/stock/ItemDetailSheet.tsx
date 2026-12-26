"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/client-api";
import {
  formatBaht,
  formatQuantity,
  formatShortDate,
  toLocalDateInputValue,
} from "@/lib/stock-format";
import type { Item, StockMutationResponse, StockTransaction } from "@/lib/types";

interface ItemDetailSheetProps {
  item: Item;
  onClose: () => void;
  onEdit: (item: Item) => void;
  onRestock: (item: Item) => void;
  onChanged: (updatedItem: Item, message?: string) => void;
}

type InlineMode = "none" | "out" | "adjust" | "archive_confirm";

export function ItemDetailSheet({
  item,
  onClose,
  onEdit,
  onRestock,
  onChanged,
}: ItemDetailSheetProps) {
  const [currentItem, setCurrentItem] = useState<Item>(item);
  const [transactions, setTransactions] = useState<StockTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<InlineMode>("none");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Detailed stock-out & adjust inputs
  const [outQty, setOutQty] = useState("1");
  const [outDate, setOutDate] = useState(toLocalDateInputValue());
  const [outNote, setOutNote] = useState("");
  const [adjustStock, setAdjustStock] = useState(String(item.current_stock));
  const [adjustNote, setAdjustNote] = useState("");

  async function loadDetail(itemId: number) {
    setLoading(true);
    try {
      const response = await apiFetch(`/api/v1/items/${itemId}`);
      if (!response.ok) {
        setError("โหลดประวัติไม่สำเร็จ");
        setLoading(false);
        return;
      }
      const body = (await response.json()) as {
        item: Item;
        transactions: StockTransaction[];
      };
      setCurrentItem(body.item);
      setTransactions(body.transactions);
      setAdjustStock(String(body.item.current_stock));
    } catch {
      setError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;

    apiFetch(`/api/v1/items/${item.id}`)
      .then(async (response) => {
        if (!active) return;
        if (!response.ok) {
          setError("โหลดประวัติไม่สำเร็จ");
          return;
        }
        const body = (await response.json()) as {
          item: Item;
          transactions: StockTransaction[];
        };
        if (!active) return;
        setCurrentItem(body.item);
        setTransactions(body.transactions);
        setAdjustStock(String(body.item.current_stock));
      })
      .catch(() => {
        if (active) setError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [item.id]);

  async function handleDetailedOut(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);

    try {
      const response = await apiFetch(`/api/v1/items/${currentItem.id}/stock_out`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          input_qty: Number(outQty),
          occurred_at: outDate ? `${outDate}T12:00:00+07:00` : undefined,
          note: outNote.trim() || null,
        }),
      });
      const body = (await response.json()) as Partial<StockMutationResponse> & {
        error?: { message?: string };
      };
      if (!response.ok || !body.item) {
        setError(body.error?.message || "ตัดสต็อกไม่สำเร็จ");
        setBusy(false);
        return;
      }

      setMode("none");
      setOutQty("1");
      setOutNote("");
      onChanged(body.item, `ตัดสต็อก ${body.item.name} แล้ว`);
      await loadDetail(currentItem.id);
    } catch {
      setError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
    } finally {
      setBusy(false);
    }
  }

  async function handleAdjust(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);

    try {
      const response = await apiFetch(`/api/v1/items/${currentItem.id}/adjust`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          new_stock: Number(adjustStock),
          note: adjustNote.trim() || "ปรับยอดสต็อก",
        }),
      });
      const body = (await response.json()) as Partial<StockMutationResponse> & {
        error?: { message?: string };
      };
      if (!response.ok || !body.item) {
        setError(body.error?.message || "ปรับยอดไม่สำเร็จ");
        setBusy(false);
        return;
      }

      setMode("none");
      setAdjustNote("");
      onChanged(body.item, `ปรับยอด ${body.item.name} เรียบร้อย`);
      await loadDetail(currentItem.id);
    } catch {
      setError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
    } finally {
      setBusy(false);
    }
  }

  async function handleUndo(txId: number) {
    setBusy(true);
    setError(null);
    try {
      const response = await apiFetch(`/api/v1/stock_transactions/${txId}/undo`, {
        method: "POST",
      });
      const body = (await response.json()) as Partial<StockMutationResponse> & {
        error?: { message?: string };
      };
      if (!response.ok || !body.item) {
        setError(body.error?.message || "ย้อนรายการไม่สำเร็จ");
        setBusy(false);
        return;
      }

      onChanged(body.item, "ย้อนรายการล่าสุดแล้ว");
      await loadDetail(currentItem.id);
    } catch {
      setError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleArchive(archive: boolean) {
    setBusy(true);
    setError(null);
    try {
      const response = await apiFetch(`/api/v1/items/${currentItem.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ item: { archived: archive } }),
      });
      const body = (await response.json()) as {
        item?: Item;
        error?: { message?: string };
      };
      if (!response.ok || !body.item) {
        setError(body.error?.message || "อัปเดตสถานะไม่สำเร็จ");
        setBusy(false);
        return;
      }

      onChanged(body.item, archive ? "เก็บรายการเข้าถาวรแล้ว" : "กู้คืนรายการแล้ว");
      onClose();
    } catch {
      setError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
      setBusy(false);
    }
  }

  const isArchived = Boolean(currentItem.archived_at);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`รายละเอียด ${currentItem.name}`}
      className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 sm:items-center"
    >
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:rounded-2xl">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-[var(--ink)]">
              {currentItem.name}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--muted)]">
              {currentItem.category_name || "ไม่ระบุหมวด"} ·{" "}
              {currentItem.min_stock <= 0
                ? "เตือนตอนหมด (0)"
                : `เริ่มเตือนเมื่อเหลือ ≤ ${formatQuantity(currentItem.min_stock)} ${currentItem.base_unit}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-lg px-2 py-1 text-sm text-[var(--muted)] hover:bg-[var(--bg)]"
          >
            ปิด
          </button>
        </div>

        <div className="mb-4 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4">
          <div className="flex items-baseline justify-between">
            <span className="text-xs text-[var(--muted)]">คงเหลือปัจจุบัน</span>
            <span className="text-2xl font-semibold tabular-nums text-[var(--ink)]">
              {formatQuantity(currentItem.current_stock)}{" "}
              <span className="text-sm font-normal text-[var(--muted)]">
                {currentItem.base_unit}
              </span>
            </span>
          </div>
          {currentItem.notes && (
            <p className="mt-2 border-t border-[var(--border)] pt-2 text-xs text-[var(--muted)]">
              {currentItem.notes}
            </p>
          )}
        </div>

        {!isArchived ? (
          <div className="mb-4 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onRestock(currentItem)}
              className="rounded-xl bg-[var(--accent)] px-3 py-2.5 text-xs font-semibold text-white"
            >
              + เติมสต็อก (Stock-In)
            </button>
            <button
              type="button"
              onClick={() => setMode(mode === "out" ? "none" : "out")}
              className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-xs font-semibold text-[var(--ink)]"
            >
              ตัดละเอียด (-N)
            </button>
            <button
              type="button"
              onClick={() => setMode(mode === "adjust" ? "none" : "adjust")}
              className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-xs font-semibold text-[var(--ink)]"
            >
              ปรับยอดจริง (Adjust)
            </button>
            <button
              type="button"
              onClick={() => onEdit(currentItem)}
              className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-xs font-semibold text-[var(--ink)]"
            >
              แก้ไขข้อมูล
            </button>
          </div>
        ) : (
          <div className="mb-4 flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleToggleArchive(false)}
              className="flex-1 rounded-xl bg-[var(--accent)] px-3 py-2.5 text-xs font-semibold text-white"
            >
              กู้คืนรายการ
            </button>
            <button
              type="button"
              onClick={() => onEdit(currentItem)}
              className="rounded-xl border border-[var(--border)] px-4 py-2.5 text-xs font-semibold text-[var(--ink)]"
            >
              แก้ไข
            </button>
          </div>
        )}

        {mode === "out" && (
          <form
            onSubmit={handleDetailedOut}
            className="mb-4 space-y-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3"
          >
            <p className="text-xs font-semibold text-[var(--ink)]">
              ตัดสต็อกหลายชิ้น / ระบุรายละเอียด
            </p>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                min="0.01"
                step="any"
                required
                value={outQty}
                onChange={(e) => setOutQty(e.target.value)}
                placeholder="จำนวน"
                className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm tabular-nums"
              />
              <input
                type="date"
                value={outDate}
                onChange={(e) => setOutDate(e.target.value)}
                className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm"
              />
            </div>
            <input
              type="text"
              maxLength={1000}
              value={outNote}
              onChange={(e) => setOutNote(e.target.value)}
              placeholder="หมายเหตุ (ไม่บังคับ)"
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-[var(--accent)] py-2 text-xs font-semibold text-white disabled:opacity-60"
            >
              ยืนยันตัดสต็อก
            </button>
          </form>
        )}

        {mode === "adjust" && (
          <form
            onSubmit={handleAdjust}
            className="mb-4 space-y-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3"
          >
            <p className="text-xs font-semibold text-[var(--ink)]">
              ปรับยอดให้ตรงของจริง (ไม่คิดในยอดซื้อ)
            </p>
            <input
              type="number"
              min="0"
              step="any"
              required
              value={adjustStock}
              onChange={(e) => setAdjustStock(e.target.value)}
              placeholder={`ยอดจริง (${currentItem.base_unit})`}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm tabular-nums"
            />
            <input
              type="text"
              maxLength={1000}
              value={adjustNote}
              onChange={(e) => setAdjustNote(e.target.value)}
              placeholder="เหตุผล เช่น นับสต็อกปลายเดือน"
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-[var(--accent)] py-2 text-xs font-semibold text-white disabled:opacity-60"
            >
              บันทึกการปรับยอด
            </button>
          </form>
        )}

        {error && (
          <p role="alert" className="mb-3 text-xs font-medium text-[var(--alert)]">
            {error}
          </p>
        )}

        <div className="space-y-2">
          <h3 className="text-xs font-semibold text-[var(--muted)]">
            ประวัติเคลื่อนไหว (Ledger)
          </h3>

          {loading ? (
            <p className="py-4 text-center text-xs text-[var(--muted)]">กำลังโหลด...</p>
          ) : transactions.length === 0 ? (
            <p className="py-4 text-center text-xs text-[var(--muted)]">
              ยังไม่มีประวัติการเติมหรือตัดสต็อก
            </p>
          ) : (
            <ul className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)]">
              {transactions.map((tx) => {
                const isUndone = Boolean(tx.undone_at);
                const sign = tx.base_qty_delta > 0 ? "+" : "";
                const typeLabel =
                  tx.tx_type === "in"
                    ? "ซื้อเข้า"
                    : tx.tx_type === "out"
                      ? "ใช้ไป"
                      : "ปรับยอด";
                const priceLabel =
                  tx.price_status === "known"
                    ? formatBaht(tx.total_price)
                    : tx.price_status === "free"
                      ? "ฟรี 0฿"
                      : tx.price_status === "unknown"
                        ? "N/A"
                        : null;

                return (
                  <li
                    key={tx.id}
                    className={`flex items-start justify-between gap-3 px-3 py-2.5 text-xs ${
                      isUndone ? "opacity-50" : ""
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-[var(--ink)]">
                          {typeLabel}
                        </span>
                        <span
                          className={`font-semibold tabular-nums ${
                            tx.base_qty_delta > 0
                              ? "text-[var(--accent)]"
                              : "text-[var(--alert)]"
                          }`}
                        >
                          {sign}
                          {formatQuantity(tx.base_qty_delta)} {tx.base_unit}
                        </span>
                        {tx.unit_multiplier > 1 && (
                          <span className="text-[var(--muted)]">
                            ({formatQuantity(tx.input_qty)} {tx.input_unit})
                          </span>
                        )}
                        {tx.brand_name && (
                          <span className="rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--ink)]">
                            {tx.brand_name}
                            {tx.variant_name ? ` · ${tx.variant_name}` : ""}
                          </span>
                        )}
                        {priceLabel && (
                          <span className="rounded bg-[var(--bg)] px-1.5 py-0.5 text-[10px] text-[var(--muted)]">
                            {priceLabel}
                          </span>
                        )}
                        {isUndone && (
                          <span className="text-[10px] text-[var(--muted)]">
                            (ย้อนแล้ว)
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[var(--muted)]">
                        {formatShortDate(tx.occurred_at)} · คงเหลือ{" "}
                        {formatQuantity(tx.stock_after)}
                        {tx.note ? ` · ${tx.note}` : ""}
                      </p>
                    </div>

                    {tx.undoable && !isUndone && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleUndo(tx.id)}
                        className="shrink-0 rounded-lg border border-[var(--border)] px-2 py-1 text-[11px] font-medium text-[var(--ink)] hover:bg-[var(--bg)]"
                      >
                        ย้อน
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {!isArchived && (
          <div className="mt-5 border-t border-[var(--border)] pt-4">
            {mode === "archive_confirm" ? (
              <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--alert-soft)] p-3">
                <span className="text-xs text-[var(--alert)]">
                  ยืนยันเก็บรายการนี้เข้าถาวร?
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setMode("none")}
                    className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleToggleArchive(true)}
                    className="rounded-lg bg-[var(--alert)] px-2.5 py-1 text-xs font-semibold text-white"
                  >
                    เก็บถาวร
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setMode("archive_confirm")}
                className="w-full rounded-xl py-2 text-xs font-medium text-[var(--muted)] hover:bg-[var(--bg)] hover:text-[var(--alert)]"
              >
                เก็บรายการนี้เข้าถาวร (Archive)
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
