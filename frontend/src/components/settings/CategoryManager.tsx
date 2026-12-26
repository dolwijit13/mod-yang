"use client";

import { useState } from "react";
import { apiFetch } from "@/lib/client-api";
import type { Category } from "@/lib/types";

interface CategoryManagerProps {
  initialCategories: Category[];
}

export function CategoryManager({ initialCategories }: CategoryManagerProps) {
  const [categories, setCategories] = useState<Category[]>(initialCategories);
  const [newName, setNewName] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingName, setEditingName] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    if (!newName.trim()) return;
    setBusy(true);
    setError(null);

    try {
      const response = await apiFetch("/api/v1/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category: { name: newName.trim() } }),
      });
      const body = (await response.json()) as {
        category?: Category;
        error?: { message?: string };
      };
      if (!response.ok || !body.category) {
        setError(body.error?.message || "เพิ่มหมวดหมู่ไม่สำเร็จ");
        return;
      }

      setCategories((prev) => [...prev, body.category!]);
      setNewName("");
    } catch {
      setError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
    } finally {
      setBusy(false);
    }
  }

  async function handleRename(id: number) {
    if (!editingName.trim()) return;
    setBusy(true);
    setError(null);

    try {
      const response = await apiFetch(`/api/v1/categories/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category: { name: editingName.trim() } }),
      });
      const body = (await response.json()) as {
        category?: Category;
        error?: { message?: string };
      };
      if (!response.ok || !body.category) {
        setError(body.error?.message || "แก้ไขหมวดหมู่ไม่สำเร็จ");
        return;
      }

      setCategories((prev) =>
        prev.map((cat) => (cat.id === id ? body.category! : cat))
      );
      setEditingId(null);
    } catch {
      setError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(id: number) {
    setBusy(true);
    setError(null);

    try {
      const response = await apiFetch(`/api/v1/categories/${id}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        setError("ลบหมวดหมู่ไม่สำเร็จ");
        return;
      }

      setCategories((prev) => prev.filter((cat) => cat.id !== id));
      setConfirmDeleteId(null);
    } catch {
      setError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
      <h2 className="text-sm font-semibold text-[var(--ink)]">
        หมวดหมู่ของใช้ ({categories.length})
      </h2>

      <form onSubmit={handleCreate} className="flex gap-2">
        <input
          type="text"
          maxLength={60}
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="เพิ่มหมวดหมู่ใหม่..."
          className="min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--ink)]"
        />
        <button
          type="submit"
          disabled={busy || !newName.trim()}
          className="shrink-0 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50"
        >
          เพิ่ม
        </button>
      </form>

      {error && (
        <p role="alert" className="text-xs text-[var(--alert)]">
          {error}
        </p>
      )}

      {categories.length === 0 ? (
        <p className="py-2 text-xs text-[var(--muted)]">ยังไม่มีหมวดหมู่</p>
      ) : (
        <ul className="divide-y divide-[var(--border)]">
          {categories.map((cat) => (
            <li key={cat.id} className="py-2.5">
              {editingId === cat.id ? (
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={60}
                    value={editingName}
                    onChange={(e) => setEditingName(e.target.value)}
                    className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-sm"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRename(cat.id)}
                    className="rounded-lg bg-[var(--accent)] px-2.5 py-1 text-xs font-semibold text-white"
                  >
                    บันทึก
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    className="rounded-lg border border-[var(--border)] px-2.5 py-1 text-xs text-[var(--muted)]"
                  >
                    ยกเลิก
                  </button>
                </div>
              ) : confirmDeleteId === cat.id ? (
                <div className="flex items-center justify-between gap-2 rounded-lg bg-[var(--alert-soft)] px-2.5 py-1.5 text-xs">
                  <span className="text-[var(--alert)]">
                    ลบ &ldquo;{cat.name}&rdquo;? (ของใช้จะยังอยู่)
                  </span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="rounded bg-[var(--surface)] px-2 py-0.5 text-[var(--ink)]"
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDelete(cat.id)}
                      className="rounded bg-[var(--alert)] px-2 py-0.5 font-semibold text-white"
                    >
                      ลบ
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[var(--ink)]">
                      {cat.name}
                    </p>
                    <p className="text-[11px] text-[var(--muted)]">
                      {cat.items_count ?? 0} รายการ
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(cat.id);
                        setEditingName(cat.name);
                      }}
                      className="rounded-lg border border-[var(--border)] px-2.5 py-1 text-xs text-[var(--ink)]"
                    >
                      แก้ชื่อ
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(cat.id)}
                      className="rounded-lg border border-[var(--border)] px-2.5 py-1 text-xs text-[var(--alert)]"
                    >
                      ลบ
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
