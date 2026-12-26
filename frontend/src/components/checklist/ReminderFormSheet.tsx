"use client";

import { useState } from "react";
import { apiFetch } from "@/lib/client-api";
import { formatRecurrenceLabel } from "@/lib/reminder-format";
import { toLocalDateInputValue } from "@/lib/stock-format";
import type { CustomReminder, ReminderRecurrence } from "@/lib/types";

const QUICK_PRESETS: { title: string; recurrence: ReminderRecurrence }[] = [
  { title: "จ่ายค่าบัตรเครดิต", recurrence: "monthly" },
  { title: "จ่ายค่าเน็ต / มือถือ", recurrence: "monthly" },
  { title: "จ่ายค่าน้ำ / ค่าไฟ", recurrence: "monthly" },
  { title: "ล้างแอร์", recurrence: "yearly" },
  { title: "ต่อประกัน / ภาษีรถ", recurrence: "yearly" },
];

const RECURRENCE_OPTIONS: ReminderRecurrence[] = [
  "once",
  "weekly",
  "monthly",
  "yearly",
];

const LEAD_DAY_OPTIONS = [0, 1, 3, 7];

interface ReminderFormSheetProps {
  editingReminder?: CustomReminder | null;
  onClose: () => void;
  onSaved: (reminder: CustomReminder) => void;
}

export function ReminderFormSheet({
  editingReminder = null,
  onClose,
  onSaved,
}: ReminderFormSheetProps) {
  const isEditing = Boolean(editingReminder);

  const [title, setTitle] = useState(editingReminder?.title ?? "");
  const [recurrence, setRecurrence] = useState<ReminderRecurrence>(
    editingReminder?.recurrence ?? "monthly"
  );
  const [nextDueDate, setNextDueDate] = useState(
    editingReminder?.next_due_date ?? toLocalDateInputValue()
  );
  const [leadDays, setLeadDays] = useState(editingReminder?.lead_days ?? 0);
  const [note, setNote] = useState(editingReminder?.note ?? "");
  const [active, setActive] = useState(editingReminder?.active ?? true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleRecurrenceChange(next: ReminderRecurrence) {
    setRecurrence(next);
    if (next === "weekly" && leadDays > 6) {
      setLeadDays(3);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError("กรุณากรอกชื่อรายการแจ้งเตือน");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const url = isEditing
        ? `/api/v1/custom_reminders/${editingReminder!.id}`
        : "/api/v1/custom_reminders";
      const method = isEditing ? "PATCH" : "POST";

      const res = await apiFetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          custom_reminder: {
            title: trimmedTitle,
            recurrence,
            next_due_date: nextDueDate,
            lead_days: leadDays,
            note: note.trim() || null,
            active,
          },
        }),
      });

      if (!res.ok) {
        const errBody = (await res.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        setError(errBody?.error?.message || "ไม่สามารถบันทึกการแจ้งเตือนได้");
        return;
      }

      const data = (await res.json()) as { reminder: CustomReminder };
      onSaved(data.reminder);
    } catch {
      setError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-black/40"
      role="dialog"
      aria-modal="true"
      aria-label={isEditing ? "แก้ไขการแจ้งเตือน" : "ตั้งเตือนกำหนดเอง"}
      onClick={onClose}
    >
      <div
        className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-[var(--border)] bg-[var(--surface)] p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-[var(--ink)]">
            {isEditing ? "แก้ไขการแจ้งเตือน" : "ตั้งเตือนกำหนดเอง"}
          </h2>
          <button
            type="button"
            aria-label="ปิดหน้าต่าง"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-lg text-[var(--muted)] hover:bg-[var(--bg)] hover:text-[var(--ink)]"
          >
            ×
          </button>
        </div>

        {!isEditing && (
          <div className="mb-4">
            <p className="mb-1.5 text-[11px] font-medium text-[var(--muted)]">
              ตัวอย่างยอดนิยม
            </p>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_PRESETS.map((preset) => (
                <button
                  key={preset.title}
                  type="button"
                  onClick={() => {
                    setTitle(preset.title);
                    handleRecurrenceChange(preset.recurrence);
                  }}
                  className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 text-xs text-[var(--ink)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                >
                  {preset.title}
                </button>
              ))}
            </div>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div>
            <label
              htmlFor="reminder-title"
              className="mb-1 block text-xs font-medium text-[var(--muted)]"
            >
              หัวข้อแจ้งเตือน *
            </label>
            <input
              id="reminder-title"
              type="text"
              required
              maxLength={160}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="เช่น จ่ายค่าบัตรเครดิต KBank"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-medium text-[var(--muted)]">
              ความถี่
            </span>
            <div className="grid grid-cols-4 gap-1.5">
              {RECURRENCE_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => handleRecurrenceChange(opt)}
                  className={`rounded-xl border px-2 py-2 text-xs font-medium transition-colors ${
                    recurrence === opt
                      ? "border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]"
                      : "border-[var(--border)] bg-[var(--bg)] text-[var(--muted)] hover:text-[var(--ink)]"
                  }`}
                >
                  {formatRecurrenceLabel(opt)}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="reminder-due-date"
              className="mb-1 block text-xs font-medium text-[var(--muted)]"
            >
              วันที่ครบกำหนด *
            </label>
            <input
              id="reminder-due-date"
              type="date"
              required
              value={nextDueDate}
              onChange={(e) => setNextDueDate(e.target.value)}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-medium text-[var(--muted)]">
              เริ่มเตือนล่วงหน้า
            </span>
            <div className="grid grid-cols-4 gap-1.5">
              {LEAD_DAY_OPTIONS.map((days) => {
                const disabled = recurrence === "weekly" && days > 6;
                return (
                  <button
                    key={days}
                    type="button"
                    disabled={disabled}
                    onClick={() => setLeadDays(days)}
                    className={`rounded-xl border px-2 py-2 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                      leadDays === days
                        ? "border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]"
                        : "border-[var(--border)] bg-[var(--bg)] text-[var(--muted)] hover:text-[var(--ink)]"
                    }`}
                  >
                    {days === 0 ? "ตรงวัน" : `${days} วัน`}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor="reminder-note"
              className="mb-1 block text-xs font-medium text-[var(--muted)]"
            >
              โน้ตเพิ่มเติม (ไม่บังคับ)
            </label>
            <textarea
              id="reminder-note"
              rows={2}
              maxLength={1000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="เช่น ตัดบัญชีอัตโนมัติ / จำนวนเงินคร่าวๆ"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          {isEditing && (
            <label className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-sm text-[var(--ink)]">
              <span>เปิดใช้งานการแจ้งเตือนนี้</span>
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="h-4 w-4 accent-[var(--accent)]"
              />
            </label>
          )}

          {error && (
            <p
              role="alert"
              className="rounded-xl bg-[var(--alert-soft)] px-3 py-2 text-xs text-[var(--alert)]"
            >
              {error}
            </p>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-4 py-2.5 text-sm font-medium text-[var(--ink)]"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              {submitting ? "กำลังบันทึก..." : isEditing ? "บันทึกการแก้ไข" : "ตั้งเตือน"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
