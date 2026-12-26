"use client";

import { useCallback, useState } from "react";
import { SearchableCombobox } from "@/components/ui/SearchableCombobox";
import { apiFetch } from "@/lib/client-api";
import type { ComboboxOption, ComboboxValue } from "@/lib/combobox";
import {
  computeRestockPreview,
  formatBaht,
  formatQuantity,
  toLocalDateInputValue,
} from "@/lib/stock-format";
import type {
  Item,
  ItemBrand,
  ItemVariant,
  StockInPriceStatus,
  StockMutationResponse,
} from "@/lib/types";

interface StockInSheetProps {
  item: Item;
  onClose: () => void;
  onCompleted: (result: StockMutationResponse) => void;
}

export function StockInSheet({
  item,
  onClose,
  onCompleted,
}: StockInSheetProps) {
  const hasPack = Boolean(item.default_pack_unit && item.default_pack_size);

  const [usePack, setUsePack] = useState(hasPack);
  const [qty, setQty] = useState("1");
  const [brand, setBrand] = useState<ComboboxValue>({ id: null, label: "" });
  const [variant, setVariant] = useState<ComboboxValue>({ id: null, label: "" });
  const [priceStatus, setPriceStatus] = useState<StockInPriceStatus>("known");
  const [totalPrice, setTotalPrice] = useState("");
  const [occurredDate, setOccurredDate] = useState(toLocalDateInputValue());
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchBrands = useCallback(
    async (query: string): Promise<ComboboxOption[]> => {
      const params = new URLSearchParams();
      if (query.trim()) params.set("q", query.trim());
      const res = await apiFetch(
        `/api/v1/items/${item.id}/brands${params.toString() ? `?${params.toString()}` : ""}`
      );
      if (!res.ok) return [];
      const data = (await res.json()) as { brands: ItemBrand[] };
      return data.brands.map((b) => ({ id: b.id, label: b.name }));
    },
    [item.id]
  );

  const fetchVariants = useCallback(
    async (query: string): Promise<ComboboxOption[]> => {
      if (brand.id === null) return [];
      const params = new URLSearchParams();
      if (query.trim()) params.set("q", query.trim());
      const res = await apiFetch(
        `/api/v1/item_brands/${brand.id}/variants${params.toString() ? `?${params.toString()}` : ""}`
      );
      if (!res.ok) return [];
      const data = (await res.json()) as { variants: ItemVariant[] };
      return data.variants.map((v) => ({ id: v.id, label: v.name }));
    },
    [brand.id]
  );

  const multiplier = usePack && hasPack ? item.default_pack_size! : 1;
  const activeUnit = usePack && hasPack ? item.default_pack_unit! : item.base_unit;
  const preview = computeRestockPreview(Number(qty), multiplier, priceStatus, totalPrice);
  const hasBrandText = brand.label.trim().length > 0;

  function stepQty(delta: number) {
    const next = Math.max(1, (Number(qty) || 0) + delta);
    setQty(String(next));
  }

  function handleBrandChange(next: ComboboxValue) {
    const changed = next.id !== brand.id || next.label !== brand.label;
    setBrand(next);
    if (changed) {
      setVariant({ id: null, label: "" });
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);

    const payload: Record<string, unknown> = {
      input_qty: Number(qty),
      use_pack: usePack && hasPack,
      price_status: priceStatus,
      note: note.trim() || null,
      occurred_at: occurredDate ? `${occurredDate}T12:00:00+07:00` : undefined,
    };

    if (brand.id !== null) {
      payload.brand_id = brand.id;
    } else if (brand.label.trim()) {
      payload.brand_name = brand.label.trim();
    }

    if (hasBrandText) {
      if (variant.id !== null) {
        payload.variant_id = variant.id;
      } else if (variant.label.trim()) {
        payload.variant_name = variant.label.trim();
      }
    }

    if (priceStatus === "known") {
      payload.total_price = Number(totalPrice);
    }

    try {
      const response = await apiFetch(`/api/v1/items/${item.id}/stock_in`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const body = (await response.json()) as Partial<StockMutationResponse> & {
        error?: { message?: string };
      };

      if (!response.ok || !body.item || !body.transaction) {
        setError(body.error?.message || "เติมสต็อกไม่สำเร็จ");
        setSubmitting(false);
        return;
      }

      onCompleted({ item: body.item, transaction: body.transaction });
    } catch {
      setError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`เติมสต็อก ${item.name}`}
      className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 sm:items-center"
    >
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:rounded-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-semibold text-[var(--ink)]">
              เติมสต็อก: {item.name}
            </h2>
            <p className="text-xs text-[var(--muted)]">
              คงเหลือปัจจุบัน {formatQuantity(item.current_stock)} {item.base_unit}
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

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--bg)]/60 p-3">
            <SearchableCombobox
              label="ยี่ห้อ (ไม่บังคับ)"
              placeholder="ค้นหาหรือเพิ่มยี่ห้อ เช่น Fineline, Attack"
              value={brand}
              onChange={handleBrandChange}
              fetchOptions={fetchBrands}
              maxLength={80}
              createPrefix="เพิ่มยี่ห้อ"
              emptyText="ยังไม่มียี่ห้อที่บันทึกสำหรับของชิ้นนี้"
            />
            <SearchableCombobox
              label="ชนิด / กลิ่น (ไม่บังคับ)"
              placeholder="ค้นหาหรือเพิ่มกลิ่น/สูตร เช่น สีชมพู, ซากุระ"
              value={variant}
              onChange={setVariant}
              fetchOptions={brand.id !== null ? fetchVariants : undefined}
              maxLength={80}
              disabled={!hasBrandText}
              disabledHint="เลือกหรือพิมพ์ยี่ห้อก่อน"
              createPrefix="เพิ่มชนิด/กลิ่น"
              emptyText="ยังไม่มีชนิด/กลิ่นที่บันทึกสำหรับยี่ห้อนี้"
            />
          </div>

          {hasPack && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setUsePack(true)}
                className={`rounded-xl border px-3 py-2.5 text-sm font-medium ${
                  usePack
                    ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                    : "border-[var(--border)] bg-[var(--bg)] text-[var(--ink)]"
                }`}
              >
                {item.default_pack_unit} (×{formatQuantity(item.default_pack_size!)})
              </button>
              <button
                type="button"
                onClick={() => setUsePack(false)}
                className={`rounded-xl border px-3 py-2.5 text-sm font-medium ${
                  !usePack
                    ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                    : "border-[var(--border)] bg-[var(--bg)] text-[var(--ink)]"
                }`}
              >
                {item.base_unit}
              </button>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--muted)]">
              จำนวนที่ซื้อ ({activeUnit})
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => stepQty(-1)}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--bg)] text-lg font-semibold"
              >
                -
              </button>
              <input
                type="number"
                min="0.01"
                step="any"
                required
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                className="h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] text-center text-base font-semibold tabular-nums"
              />
              <button
                type="button"
                onClick={() => stepQty(1)}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--bg)] text-lg font-semibold"
              >
                +
              </button>
            </div>
            <p className="mt-1.5 text-xs text-[var(--accent)]">
              จะเพิ่มเข้าสต็อก +{formatQuantity(preview.baseQty)} {item.base_unit} (รวมเป็น{" "}
              {formatQuantity(item.current_stock + preview.baseQty)} {item.base_unit})
            </p>
          </div>

          <div className="space-y-2.5">
            <label className="block text-xs font-medium text-[var(--muted)]">ราคา</label>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { key: "known", label: "ระบุราคา (฿)" },
                  { key: "unknown", label: "N/A" },
                  { key: "free", label: "ฟรี 0฿" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setPriceStatus(opt.key)}
                  className={`rounded-xl border py-2 text-xs font-semibold ${
                    priceStatus === opt.key
                      ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                      : "border-[var(--border)] bg-[var(--bg)] text-[var(--muted)]"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {priceStatus === "known" && (
              <div>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={totalPrice}
                  onChange={(e) => setTotalPrice(e.target.value)}
                  placeholder="ราคารวมทั้งหมด (บาท)"
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-sm tabular-nums focus:border-[var(--accent)] focus:outline-none"
                />
                {preview.unitPrice !== null && (
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    เฉลี่ย {formatBaht(preview.unitPrice)} / {item.base_unit}
                  </p>
                )}
              </div>
            )}

            {priceStatus === "unknown" && (
              <p className="text-xs text-[var(--muted)]">
                บันทึกเป็น N/A — จะไม่ถูกนำมารวมในยอดซื้อหรือค่าเฉลี่ยรายเดือน
              </p>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--muted)]">
              วันที่ซื้อ
            </label>
            <input
              type="date"
              value={occurredDate}
              onChange={(e) => setOccurredDate(e.target.value)}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-sm text-[var(--ink)]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--muted)]">
              หมายเหตุ (Note)
            </label>
            <input
              type="text"
              maxLength={1000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="เช่น ซื้อจาก Tops, มีโปร 1 แถม 1"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-sm text-[var(--ink)]"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-[var(--alert)]">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-[var(--accent)] py-3 text-sm font-semibold text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60"
          >
            {submitting ? "กำลังบันทึก..." : "ยืนยันเติมสต็อก"}
          </button>
        </form>
      </div>
    </div>
  );
}
