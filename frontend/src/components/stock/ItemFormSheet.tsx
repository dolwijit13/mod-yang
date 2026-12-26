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
  Category,
  Item,
  ItemBrand,
  ItemVariant,
  StockInPriceStatus,
  StockMutationResponse,
} from "@/lib/types";

const UNIT_PRESETS = ["ชิ้น", "ม้วน", "ก้อน", "ขวด", "ซอง", "กล่อง", "ถุง"];

interface ItemFormSheetProps {
  categories: Category[];
  editingItem?: Item | null;
  onClose: () => void;
  onSaved: (item: Item) => void;
  onRestockedExisting?: (result: StockMutationResponse) => void;
}

export function ItemFormSheet({
  categories,
  editingItem,
  onClose,
  onSaved,
  onRestockedExisting,
}: ItemFormSheetProps) {
  const isEditing = Boolean(editingItem);

  const [itemSelection, setItemSelection] = useState<ComboboxValue<Item>>({
    id: editingItem?.id ?? null,
    label: editingItem?.name ?? "",
    data: editingItem ?? undefined,
  });

  // Shared brand/variant cascading state (used when creating or restocking matched existing item)
  const [brand, setBrand] = useState<ComboboxValue>({ id: null, label: "" });
  const [variant, setVariant] = useState<ComboboxValue>({ id: null, label: "" });

  // Fields for creating/editing item metadata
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

  // Opening stock fields (new item) / Restock fields (matched existing item)
  const [initialStock, setInitialStock] = useState("");
  const [restockQty, setRestockQty] = useState("1");
  const [restockUsePack, setRestockUsePack] = useState(false);
  const [occurredDate, setOccurredDate] = useState(toLocalDateInputValue());
  const [restockNote, setRestockNote] = useState("");
  const [priceStatus, setPriceStatus] = useState<StockInPriceStatus>("unknown");
  const [totalPrice, setTotalPrice] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const matchedExisting: Item | null =
    !isEditing && itemSelection.id !== null && itemSelection.data
      ? itemSelection.data
      : null;

  const fetchItems = useCallback(
    async (query: string): Promise<ComboboxOption<Item>[]> => {
      const params = new URLSearchParams();
      if (query.trim()) params.set("q", query.trim());
      const res = await apiFetch(
        `/api/v1/items/suggest${params.toString() ? `?${params.toString()}` : ""}`
      );
      if (!res.ok) return [];
      const data = (await res.json()) as { items: Item[] };
      return data.items.map((it) => ({
        id: it.id,
        label: it.name,
        subtitle: `คงเหลือ ${formatQuantity(it.current_stock)} ${it.base_unit}${it.category_name ? ` · ${it.category_name}` : ""}`,
        badge: it.archived_at ? "เก็บถาวร" : "มีอยู่แล้ว",
        data: it,
      }));
    },
    []
  );

  const fetchBrands = useCallback(
    async (query: string): Promise<ComboboxOption[]> => {
      if (!matchedExisting) return [];
      const params = new URLSearchParams();
      if (query.trim()) params.set("q", query.trim());
      const res = await apiFetch(
        `/api/v1/items/${matchedExisting.id}/brands${params.toString() ? `?${params.toString()}` : ""}`
      );
      if (!res.ok) return [];
      const data = (await res.json()) as { brands: ItemBrand[] };
      return data.brands.map((b) => ({ id: b.id, label: b.name }));
    },
    [matchedExisting]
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

  function handleItemSelectionChange(next: ComboboxValue<Item>) {
    const itemChanged = next.id !== itemSelection.id;
    setItemSelection(next);
    if (itemChanged) {
      setBrand({ id: null, label: "" });
      setVariant({ id: null, label: "" });
      if (next.id !== null && next.data) {
        const hasPack = Boolean(
          next.data.default_pack_unit && next.data.default_pack_size
        );
        setRestockUsePack(hasPack);
        setRestockQty("1");
        setPriceStatus("known");
      }
    }
  }

  function handleBrandChange(next: ComboboxValue) {
    const changed = next.id !== brand.id || next.label !== brand.label;
    setBrand(next);
    if (changed) {
      setVariant({ id: null, label: "" });
    }
  }

  const hasBrandText = brand.label.trim().length > 0;
  const matchedHasPack = Boolean(
    matchedExisting?.default_pack_unit && matchedExisting?.default_pack_size
  );
  const restockMultiplier =
    matchedExisting && restockUsePack && matchedHasPack
      ? matchedExisting.default_pack_size!
      : 1;
  const restockPreview = matchedExisting
    ? computeRestockPreview(Number(restockQty), restockMultiplier, priceStatus, totalPrice)
    : null;

  async function handleSubmitExistingRestock() {
    if (!matchedExisting) return;

    // Unarchive first if the matched existing item was archived
    if (matchedExisting.archived_at) {
      const unarchiveRes = await apiFetch(`/api/v1/items/${matchedExisting.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ item: { archived: false } }),
      });
      if (!unarchiveRes.ok) {
        setError("กู้คืนรายการเดิมไม่สำเร็จ");
        setSubmitting(false);
        return;
      }
    }

    const payload: Record<string, unknown> = {
      input_qty: Number(restockQty),
      use_pack: restockUsePack && matchedHasPack,
      price_status: priceStatus,
      note: restockNote.trim() || null,
      occurred_at: occurredDate ? `${occurredDate}T12:00:00+07:00` : undefined,
    };

    if (brand.id !== null) payload.brand_id = brand.id;
    else if (brand.label.trim()) payload.brand_name = brand.label.trim();

    if (hasBrandText) {
      if (variant.id !== null) payload.variant_id = variant.id;
      else if (variant.label.trim()) payload.variant_name = variant.label.trim();
    }

    if (priceStatus === "known") payload.total_price = Number(totalPrice);

    const response = await apiFetch(`/api/v1/items/${matchedExisting.id}/stock_in`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const body = (await response.json()) as Partial<StockMutationResponse> & {
      error?: { message?: string };
    };

    if (!response.ok || !body.item || !body.transaction) {
      setError(body.error?.message || "เติมสต็อกให้รายการเดิมไม่สำเร็จ");
      setSubmitting(false);
      return;
    }

    if (onRestockedExisting) {
      onRestockedExisting({ item: body.item, transaction: body.transaction });
    } else {
      onSaved(body.item);
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      if (matchedExisting) {
        await handleSubmitExistingRestock();
        return;
      }

      const payload: Record<string, unknown> = {
        name: itemSelection.label.trim(),
        category_id: categoryId ? Number(categoryId) : null,
        base_unit: baseUnit.trim(),
        min_stock: Number(minStock || 0),
        default_pack_unit: usePackDefaults ? packUnit.trim() : null,
        default_pack_size: usePackDefaults ? Number(packSize) : null,
        notes: notes.trim() || null,
      };

      if (!isEditing) {
        if (brand.label.trim()) {
          payload.brand_name = brand.label.trim();
          if (variant.label.trim()) {
            payload.variant_name = variant.label.trim();
          }
        }

        if (initialStock.trim() && Number(initialStock) > 0) {
          payload.initial_stock = Number(initialStock);
          payload.price_status = priceStatus;
          if (priceStatus === "known") {
            payload.total_price = Number(totalPrice);
          }
        }
      }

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
            {isEditing
              ? "แก้ไขรายการ"
              : matchedExisting
                ? "เติมสต็อกรายการเดิม"
                : "เพิ่มของใช้ใหม่"}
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
          {isEditing ? (
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--muted)]">
                ชื่อของใช้ *
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={itemSelection.label}
                onChange={(e) =>
                  setItemSelection({ id: editingItem!.id, label: e.target.value })
                }
                placeholder="เช่น ทิชชู่ห้องน้ำ, สบู่เหลว"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>
          ) : (
            <SearchableCombobox<Item>
              label="ชื่อของใช้"
              placeholder="พิมพ์ 2-3 ตัวแรกเพื่อค้นหาหรือเพิ่มใหม่"
              value={itemSelection}
              onChange={handleItemSelectionChange}
              fetchOptions={fetchItems}
              required
              maxLength={120}
              createPrefix="เพิ่มของใช้ใหม่"
              emptyText="พิมพ์ชื่อของใช้ที่ต้องการเพิ่ม"
            />
          )}

          {matchedExisting ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-[var(--accent)]/30 bg-[var(--accent)]/5 px-3.5 py-2.5 text-xs text-[var(--accent)]">
                พบรายการเดิม <strong>&ldquo;{matchedExisting.name}&rdquo;</strong> (คงเหลือ{" "}
                {formatQuantity(matchedExisting.current_stock)} {matchedExisting.base_unit}) —
                ระบบจะเติมสต็อกเพิ่มให้รายการเดิมโดยไม่สร้างซ้ำ
                {matchedExisting.archived_at ? " และกู้คืนจากถาวรอัตโนมัติ" : ""}
              </div>

              <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--bg)]/60 p-3">
                <SearchableCombobox
                  label="ยี่ห้อ (ไม่บังคับ)"
                  placeholder="ค้นหาหรือเพิ่มยี่ห้อ"
                  value={brand}
                  onChange={handleBrandChange}
                  fetchOptions={fetchBrands}
                  maxLength={80}
                  createPrefix="เพิ่มยี่ห้อ"
                  emptyText="ยังไม่มียี่ห้อที่บันทึกสำหรับของชิ้นนี้"
                />
                <SearchableCombobox
                  label="ชนิด / กลิ่น (ไม่บังคับ)"
                  placeholder="ค้นหาหรือเพิ่มกลิ่น/สูตร"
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

              {matchedHasPack && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setRestockUsePack(true)}
                    className={`rounded-xl border px-3 py-2 text-xs font-medium ${
                      restockUsePack
                        ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                        : "border-[var(--border)] bg-[var(--bg)] text-[var(--ink)]"
                    }`}
                  >
                    {matchedExisting.default_pack_unit} (×
                    {formatQuantity(matchedExisting.default_pack_size!)})
                  </button>
                  <button
                    type="button"
                    onClick={() => setRestockUsePack(false)}
                    className={`rounded-xl border px-3 py-2 text-xs font-medium ${
                      !restockUsePack
                        ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                        : "border-[var(--border)] bg-[var(--bg)] text-[var(--ink)]"
                    }`}
                  >
                    {matchedExisting.base_unit}
                  </button>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--muted)]">
                  จำนวนที่ซื้อ (
                  {restockUsePack && matchedHasPack
                    ? matchedExisting.default_pack_unit
                    : matchedExisting.base_unit}
                  )
                </label>
                <input
                  type="number"
                  min="0.01"
                  step="any"
                  required
                  value={restockQty}
                  onChange={(e) => setRestockQty(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-sm font-semibold tabular-nums"
                />
                {restockPreview && (
                  <p className="mt-1 text-xs text-[var(--accent)]">
                    จะเพิ่มเข้าสต็อก +{formatQuantity(restockPreview.baseQty)}{" "}
                    {matchedExisting.base_unit} (รวมเป็น{" "}
                    {formatQuantity(matchedExisting.current_stock + restockPreview.baseQty)}{" "}
                    {matchedExisting.base_unit})
                  </p>
                )}
              </div>

              <div className="space-y-2">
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
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-sm tabular-nums"
                    />
                    {restockPreview?.unitPrice !== null && restockPreview && (
                      <p className="mt-1 text-xs text-[var(--muted)]">
                        เฉลี่ย {formatBaht(restockPreview.unitPrice)} /{" "}
                        {matchedExisting.base_unit}
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--muted)]">
                    วันที่ซื้อ
                  </label>
                  <input
                    type="date"
                    value={occurredDate}
                    onChange={(e) => setOccurredDate(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--muted)]">
                    หมายเหตุ
                  </label>
                  <input
                    type="text"
                    maxLength={1000}
                    value={restockNote}
                    onChange={(e) => setRestockNote(e.target.value)}
                    placeholder="ไม่บังคับ"
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
                  />
                </div>
              </div>
            </div>
          ) : (
            <>
              {!isEditing && (
                <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--bg)]/60 p-3">
                  <SearchableCombobox
                    label="ยี่ห้อ (ไม่บังคับ)"
                    placeholder="พิมพ์ชื่อยี่ห้อ เช่น Fineline"
                    value={brand}
                    onChange={handleBrandChange}
                    maxLength={80}
                    createPrefix="เพิ่มยี่ห้อ"
                  />
                  <SearchableCombobox
                    label="ชนิด / กลิ่น (ไม่บังคับ)"
                    placeholder="พิมพ์กลิ่น/สูตร เช่น สีชมพู, ซากุระ"
                    value={variant}
                    onChange={setVariant}
                    maxLength={80}
                    disabled={!hasBrandText}
                    disabledHint="พิมพ์ยี่ห้อก่อน"
                    createPrefix="เพิ่มชนิด/กลิ่น"
                  />
                </div>
              )}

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
                    เริ่มเตือนเมื่อเหลือ (≤)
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
                  <p className="mt-1 text-[10px] text-[var(--muted)]">
                    ใส่ 0 = เตือนตอนหมดเท่านั้น
                  </p>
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
                  placeholder="เช่น ร้านที่ซื้อประจำ หรือจุดเก็บของ"
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
            </>
          )}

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
              : matchedExisting
                ? "เติมสต็อกให้รายการเดิม"
                : isEditing
                  ? "บันทึกการแก้ไข"
                  : "เพิ่มรายการ"}
          </button>
        </form>
      </div>
    </div>
  );
}
