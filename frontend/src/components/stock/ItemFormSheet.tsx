"use client";

import { useState } from "react";
import { apiFetch } from "@/lib/client-api";
import type { Category, Item, StockInPriceStatus } from "@/lib/types";

const UNIT_PRESETS = ["ชิ้น", "ม้วน", "ก้อน", "ขวด", "ซอง", "กล่อง"];

interface ItemFormSheetProps {
  categories: Category[];
  editingItem?: Item | null;
  onClose: () => void;
  onSaved: (item: Item) => void;
}

export function ItemFormSheet({
  categories,
  editingItem,
  onClose,
  onSaved,
}: ItemFormSheetProps) {
  const isEditing = Boolean(editingItem);

  const [name, setName] = useState(editingItem?.name ?? "");
  const [categoryId, setCategoryId] = useState<string>(
    editingItem?.category_id ? String(editingItem.category_id) : ""
  );
  const [baseUnit, setBaseUnit] = useState(editingItem?.base_unit ?? "ชิ้น");
  const [minStock, setMinStock] = useState(
    editingItem ? String(editingItem.min_stock) : "1"
  );
  const [usePackDefaults, setUsePackDefaults] = useState(
    Boolean(editingItem?.default_pack_unit && editingItem?.default_pack_size)
  );
  const [packUnit, setPackUnit] = useState(editingItem?.default_pack_unit ?? "แพ็ค");
  const [packSize, setPackSize] = useState(
    editingItem?.default_pack_size ? String(editingItem.default_pack_size) : "6"
  );
  const [notes, setNotes] = useState(editingItem?.notes ?? "");

  // Opening stock fields (only when creating a new item)
  const [initialStock, setInitialStock] = useState("");
  const [priceStatus, setPriceStatus] = useState<StockInPriceStatus>("unknown");
  const [totalPrice, setTotalPrice] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);

    const payload: Record<string, unknown> = {
      name: name.trim(),
      category_id: categoryId ? Number(categoryId) : null,
      base_unit: baseUnit.trim(),
      min_stock: Number(minStock || 0),
      default_pack_unit: usePackDefaults ? packUnit.trim() : null,
      default_pack_size: usePackDefaults ? Number(packSize) : null,
      notes: notes.trim() || null,
    };

    if (!isEditing && initialStock.trim() && Number(initialStock) > 0) {
      payload.initial_stock = Number(initialStock);
      payload.price_status = priceStatus;
      if (priceStatus === "known") {
        payload.total_price = Number(totalPrice);
      }
    }

    try {
      const endpoint = isEditing ? `/api/v1/items/${editingItem!.id}` : "/api/v1/items";
      const response = await apiFetch(endpoint, {
        method: isEditing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ item: payload }),
      });

      const body = (await response.json()) as {
        item?: Item;
        error?: { message?: string };
      };

      if (!response.ok || !body.item) {
        setError(body.error?.message || "บันทึกข้อมูลไม่สำเร็จ");
        setSubmitting(false);
        return;
      }

      onSaved(body.item);
    } catch {
      setError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEditing ? "แก้ไขรายการ" : "เพิ่มของใช้ใหม่"}
      className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 sm:items-center"
    >
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:rounded-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-[var(--ink)]">
            {isEditing ? "แก้ไขรายการ" : "เพิ่มของใช้ใหม่"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-sm text-[var(--muted)] hover:bg-[var(--bg)]"
          >
            ปิด
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--muted)]">
              ชื่อของใช้ *
            </label>
            <input
              type="text"
              required
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="เช่น ทิชชู่ห้องน้ำ, สบู่เหลว"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--muted)]">
                หมวดหมู่
              </label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
              >
                <option value="">ไม่ระบุหมวด</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--muted)]">
                จุดเตือนใกล้หมด (≤)
              </label>
              <input
                type="number"
                min="0"
                step="any"
                required
                value={minStock}
                onChange={(e) => setMinStock(e.target.value)}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-sm tabular-nums text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--muted)]">
              หน่วยที่ใช้ (Base Unit) *
            </label>
            <input
              type="text"
              required
              maxLength={30}
              value={baseUnit}
              onChange={(e) => setBaseUnit(e.target.value)}
              placeholder="ชิ้น, ม้วน, ขวด"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {UNIT_PRESETS.map((unit) => (
                <button
                  key={unit}
                  type="button"
                  onClick={() => setBaseUnit(unit)}
                  className={`rounded-lg border px-2.5 py-1 text-xs ${
                    baseUnit === unit
                      ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                      : "border-[var(--border)] bg-[var(--bg)] text-[var(--muted)]"
                  }`}
                >
                  {unit}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3">
            <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-[var(--ink)]">
              <input
                type="checkbox"
                checked={usePackDefaults}
                onChange={(e) => setUsePackDefaults(e.target.checked)}
                className="h-4 w-4 accent-[var(--accent)]"
              />
              ซื้อเป็นแพ็ค/ลัง (แปลงหน่วยอัตโนมัติ)
            </label>

            {usePackDefaults && (
              <div className="mt-3 grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[11px] text-[var(--muted)]">
                    หน่วยซื้อ (เช่น แพ็ค, ลัง)
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={30}
                    value={packUnit}
                    onChange={(e) => setPackUnit(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-[var(--muted)]">
                    จำนวน {baseUnit || "หน่วย"} / {packUnit || "แพ็ค"}
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    required
                    value={packSize}
                    onChange={(e) => setPackSize(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>
            )}
          </div>

          {!isEditing && (
            <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--ink)]">
                  จำนวนคงเหลือเริ่มต้น ({baseUnit || "หน่วย"}) — เว้นว่างได้
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={initialStock}
                  onChange={(e) => setInitialStock(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm tabular-nums"
                />
              </div>

              {Number(initialStock) > 0 && (
                <>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { key: "unknown", label: "N/A" },
                        { key: "known", label: "ระบุราคา" },
                        { key: "free", label: "ฟรี 0฿" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setPriceStatus(opt.key)}
                        className={`rounded-lg border py-1.5 text-xs font-medium ${
                          priceStatus === opt.key
                            ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                            : "border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  {priceStatus === "known" && (
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      required
                      value={totalPrice}
                      onChange={(e) => setTotalPrice(e.target.value)}
                      placeholder="ราคารวม (บาท)"
                      className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm tabular-nums"
                    />
                  )}
                </>
              )}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--muted)]">
              หมายเหตุ (Note)
            </label>
            <textarea
              rows={2}
              maxLength={2000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="เช่น ยี่ห้อ กลิ่น หรือร้านที่ซื้อประจำ"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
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
            {submitting
              ? "กำลังบันทึก..."
              : isEditing
                ? "บันทึกการแก้ไข"
                : "เพิ่มรายการ"}
          </button>
        </form>
      </div>
    </div>
  );
}
