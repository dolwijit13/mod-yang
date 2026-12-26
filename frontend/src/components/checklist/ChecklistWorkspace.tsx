"use client";

import { useCallback, useState } from "react";
import { StockInSheet } from "@/components/stock/StockInSheet";
import { apiFetch } from "@/lib/client-api";
import { notifyChecklistChanged } from "@/lib/push-utils";
import {
  formatDueStatus,
  formatRecurrenceLabel,
  formatThaiDate,
} from "@/lib/reminder-format";
import { formatShortDate, toLocalDateInputValue } from "@/lib/stock-format";
import type {
  AlertTask,
  ChecklistResponse,
  CustomReminder,
  CustomRemindersResponse,
  Item,
} from "@/lib/types";
import { ReminderFormSheet } from "./ReminderFormSheet";

interface ChecklistWorkspaceProps {
  initialData: ChecklistResponse;
  initialReminders: CustomRemindersResponse;
}

export function ChecklistWorkspace({
  initialData,
  initialReminders,
}: ChecklistWorkspaceProps) {
  const [tab, setTab] = useState<"tasks" | "reminders">("tasks");
  const [data, setData] = useState<ChecklistResponse>(initialData);
  const [reminders, setReminders] = useState<CustomRemindersResponse>(initialReminders);
  const [busyTaskId, setBusyTaskId] = useState<number | null>(null);
  const [busyReminderId, setBusyReminderId] = useState<number | null>(null);
  const [restockTask, setRestockTask] = useState<{ task: AlertTask; item: Item } | null>(null);
  const [showReminderSheet, setShowReminderSheet] = useState(false);
  const [editingReminder, setEditingReminder] = useState<CustomReminder | null>(null);
  const [snoozeTaskId, setSnoozeTaskId] = useState<number | null>(null);
  const [dismissTaskId, setDismissTaskId] = useState<number | null>(null);
  const [deleteReminderId, setDeleteReminderId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const todayIso = toLocalDateInputValue();

  const reload = useCallback(async () => {
    try {
      const [cRes, rRes] = await Promise.all([
        apiFetch("/api/v1/checklist"),
        apiFetch("/api/v1/custom_reminders"),
      ]);
      let nextPendingCount: number | undefined;
      if (cRes.ok) {
        const body = (await cRes.json()) as ChecklistResponse;
        setData(body);
        nextPendingCount = body.meta.pending_count;
      }
      if (rRes.ok) {
        const body = (await rRes.json()) as CustomRemindersResponse;
        setReminders(body);
      }
      notifyChecklistChanged(nextPendingCount);
    } catch {
      // Keep current lists visible
    }
  }, []);

  async function handleMarkComplete(task: AlertTask) {
    setBusyTaskId(task.id);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch(`/api/v1/checklist/${task.id}/complete`, {
        method: "POST",
      });
      if (!res.ok) {
        setError("ไม่สามารถปิดรายการได้");
        return;
      }
      const body = (await res.json().catch(() => null)) as {
        reminder?: CustomReminder | null;
      } | null;
      if (task.source_type === "custom_reminder" && body?.reminder) {
        if (body.reminder.active) {
          setNotice(
            `ทำ "${task.title}" เสร็จแล้ว — รอบถัดไป ${formatThaiDate(body.reminder.next_due_date)}`
          );
        } else {
          setNotice(`ทำ "${task.title}" เสร็จแล้ว (ครบกำหนดครั้งเดียว)`);
        }
      } else {
        setNotice(`ทำเครื่องหมาย "${task.title}" เสร็จแล้ว`);
      }
      await reload();
    } catch {
      setError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
    } finally {
      setBusyTaskId(null);
    }
  }

  async function handleSnooze(task: AlertTask, days: number) {
    setBusyTaskId(task.id);
    setSnoozeTaskId(null);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch(`/api/v1/checklist/${task.id}/snooze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ days }),
      });
      if (!res.ok) {
        setError("ไม่สามารถเลื่อนการเตือนได้");
        return;
      }
      setNotice(`เลื่อนการเตือน "${task.title}" ไปอีก ${days} วัน`);
      await reload();
    } catch {
      setError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
    } finally {
      setBusyTaskId(null);
    }
  }

  async function handleDismiss(task: AlertTask) {
    setBusyTaskId(task.id);
    setDismissTaskId(null);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch(`/api/v1/checklist/${task.id}/dismiss`, {
        method: "POST",
      });
      if (!res.ok) {
        setError("ไม่สามารถข้ามรายการได้");
        return;
      }
      setNotice(`ข้ามรายการ "${task.title}" แล้ว`);
      await reload();
    } catch {
      setError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
    } finally {
      setBusyTaskId(null);
    }
  }

  async function handleToggleReminderActive(reminder: CustomReminder) {
    setBusyReminderId(reminder.id);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch(`/api/v1/custom_reminders/${reminder.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ custom_reminder: { active: !reminder.active } }),
      });
      if (!res.ok) {
        setError("ไม่สามารถเปลี่ยนสถานะการแจ้งเตือนได้");
        return;
      }
      setNotice(
        reminder.active
          ? `พักการเตือน "${reminder.title}" แล้ว`
          : `เปิดใช้การเตือน "${reminder.title}" แล้ว`
      );
      await reload();
    } catch {
      setError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
    } finally {
      setBusyReminderId(null);
    }
  }

  async function handleDeleteReminder(reminder: CustomReminder) {
    setBusyReminderId(reminder.id);
    setDeleteReminderId(null);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch(`/api/v1/custom_reminders/${reminder.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        setError("ไม่สามารถลบการแจ้งเตือนได้");
        return;
      }
      setNotice(`ลบการเตือน "${reminder.title}" แล้ว`);
      await reload();
    } catch {
      setError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
    } finally {
      setBusyReminderId(null);
    }
  }

  function renderTaskCard(task: AlertTask, isSnoozed: boolean) {
    const busy = busyTaskId === task.id;
    const isZero = task.item && task.item.current_stock <= 0;
    const isReminder = task.source_type === "custom_reminder";
    const dueLabel =
      isReminder && task.reminder
        ? formatDueStatus(task.reminder.next_due_date, todayIso)
        : null;
    const isOverdue = dueLabel?.startsWith("เกินกำหนด") ?? false;

    return (
      <article
        key={task.id}
        className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="mb-1 flex flex-wrap items-center gap-1.5">
              <span className="rounded bg-[var(--bg)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--muted)]">
                {isReminder
                  ? `เตือนกำหนดเอง${task.reminder ? ` · ${formatRecurrenceLabel(task.reminder.recurrence)}` : ""}`
                  : "ของใกล้หมด"}
              </span>
              {dueLabel && !isSnoozed && (
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                    isOverdue
                      ? "bg-[var(--alert-soft)] text-[var(--alert)]"
                      : "bg-[var(--accent)]/10 text-[var(--accent)]"
                  }`}
                >
                  {dueLabel}
                </span>
              )}
              {isZero && !isSnoozed && (
                <span className="rounded bg-[var(--alert)] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                  หมดแล้ว
                </span>
              )}
              {task.notify_count > 0 && (
                <span className="rounded border border-[var(--alert)]/30 bg-[var(--alert-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--alert)] tabular-nums">
                  เตือนมาแล้ว {task.notify_count} วัน
                </span>
              )}
            </div>
            <h3 className="text-[15px] font-semibold text-[var(--ink)]">{task.title}</h3>
            {task.detail && (
              <p className="mt-1 text-xs text-[var(--muted)]">{task.detail}</p>
            )}
            {isSnoozed && task.snoozed_until && (
              <p className="mt-1 text-[11px] font-medium text-[var(--accent)]">
                จะกลับมาเตือนอีกครั้ง {formatShortDate(task.snoozed_until)}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {isReminder ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleMarkComplete(task)}
              className="flex-1 rounded-xl bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              ทำเสร็จแล้ว
            </button>
          ) : (
            <>
              {task.item && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setRestockTask({ task, item: task.item! })}
                  className="flex-1 rounded-xl bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
                >
                  ซื้อแล้ว / เติมสต็อก
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleMarkComplete(task)}
                className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs font-medium text-[var(--ink)] disabled:opacity-50"
              >
                ติ๊กเสร็จ
              </button>
            </>
          )}
          {!isSnoozed && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setSnoozeTaskId(snoozeTaskId === task.id ? null : task.id)}
              className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-xs font-medium text-[var(--muted)] disabled:opacity-50"
            >
              พักไว้
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => setDismissTaskId(dismissTaskId === task.id ? null : task.id)}
            className="rounded-xl border border-[var(--border)] px-3 py-2 text-xs text-[var(--muted)] hover:text-[var(--alert)] disabled:opacity-50"
          >
            ข้าม
          </button>
        </div>

        {snoozeTaskId === task.id && (
          <div className="flex items-center gap-2 rounded-xl bg-[var(--bg)] p-2.5">
            <span className="text-xs text-[var(--muted)]">เลื่อนเตือน:</span>
            {[1, 3, 7].map((days) => (
              <button
                key={days}
                type="button"
                disabled={busy}
                onClick={() => void handleSnooze(task, days)}
                className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-semibold text-[var(--ink)]"
              >
                {days} วัน
              </button>
            ))}
          </div>
        )}

        {dismissTaskId === task.id && (
          <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--alert-soft)] px-3 py-2 text-xs">
            <span className="text-[var(--alert)]">
              {isReminder
                ? "ข้ามรอบนี้? (ถ้าตั้งซ้ำจะเลื่อนไประหว่างรอบถัดไป)"
                : "ข้ามรายการนี้โดยไม่เติมสต็อก?"}
            </span>
            <div className="flex shrink-0 gap-1.5">
              <button
                type="button"
                onClick={() => setDismissTaskId(null)}
                className="rounded bg-[var(--surface)] px-2 py-1 text-[var(--ink)]"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDismiss(task)}
                className="rounded bg-[var(--alert)] px-2 py-1 font-semibold text-white"
              >
                ยืนยันข้าม
              </button>
            </div>
          </div>
        )}
      </article>
    );
  }

  function renderReminderCard(reminder: CustomReminder) {
    const busy = busyReminderId === reminder.id;
    const dueLabel = formatDueStatus(reminder.next_due_date, todayIso);
    const isOverdue = reminder.active && dueLabel.startsWith("เกินกำหนด");

    return (
      <article
        key={reminder.id}
        className={`space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 ${
          reminder.active ? "" : "opacity-70"
        }`}
      >
        <div className="min-w-0">
          <div className="mb-1 flex flex-wrap items-center gap-1.5">
            <span className="rounded bg-[var(--bg)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--muted)]">
              {formatRecurrenceLabel(reminder.recurrence)}
            </span>
            {reminder.active ? (
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                  isOverdue || reminder.is_due
                    ? "bg-[var(--alert-soft)] text-[var(--alert)]"
                    : "bg-[var(--accent)]/10 text-[var(--accent)]"
                }`}
              >
                {dueLabel}
              </span>
            ) : (
              <span className="rounded bg-[var(--bg)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--muted)]">
                ปิดอยู่
              </span>
            )}
            {reminder.lead_days > 0 && (
              <span className="text-[10px] text-[var(--muted)] tabular-nums">
                เตือนล่วงหน้า {reminder.lead_days} วัน
              </span>
            )}
          </div>
          <h3 className="text-[15px] font-semibold text-[var(--ink)]">{reminder.title}</h3>
          <p className="mt-0.5 text-xs text-[var(--muted)] tabular-nums">
            ครบกำหนด {formatThaiDate(reminder.next_due_date)}
            {reminder.note ? ` · ${reminder.note}` : ""}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setEditingReminder(reminder);
              setShowReminderSheet(true);
            }}
            className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] disabled:opacity-50"
          >
            แก้ไข
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleToggleReminderActive(reminder)}
            className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs font-medium text-[var(--muted)] disabled:opacity-50"
          >
            {reminder.active ? "พักเตือน" : "เปิดใช้"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              setDeleteReminderId(deleteReminderId === reminder.id ? null : reminder.id)
            }
            className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs text-[var(--muted)] hover:text-[var(--alert)] disabled:opacity-50"
          >
            ลบ
          </button>
        </div>

        {deleteReminderId === reminder.id && (
          <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--alert-soft)] px-3 py-2 text-xs">
            <span className="text-[var(--alert)]">ลบการแจ้งเตือนนี้ถาวร?</span>
            <div className="flex shrink-0 gap-1.5">
              <button
                type="button"
                onClick={() => setDeleteReminderId(null)}
                className="rounded bg-[var(--surface)] px-2 py-1 text-[var(--ink)]"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDeleteReminder(reminder)}
                className="rounded bg-[var(--alert)] px-2 py-1 font-semibold text-white"
              >
                ยืนยันลบ
              </button>
            </div>
          </div>
        )}
      </article>
    );
  }

  const activeReminders = reminders.reminders.filter((r) => r.active);
  const pausedReminders = reminders.reminders.filter((r) => !r.active);

  return (
    <section className="space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--ink)]">
            เช็กลิสต์และแจ้งเตือน
          </h1>
          <p className="mt-0.5 text-xs text-[var(--muted)]">
            รวมของใกล้หมดและงานที่ตั้งเตือนเอง ส่งแจ้งเตือนซ้ำทุกเช้าจนกว่าจะจัดการ
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingReminder(null);
            setShowReminderSheet(true);
          }}
          className="shrink-0 rounded-xl bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
        >
          + ตั้งเตือน
        </button>
      </div>

      <div className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1">
        <button
          type="button"
          onClick={() => setTab("tasks")}
          className={`rounded-lg py-2 text-xs font-semibold transition-colors tabular-nums ${
            tab === "tasks"
              ? "bg-[var(--accent)] text-white"
              : "text-[var(--muted)] hover:text-[var(--ink)]"
          }`}
        >
          ต้องจัดการ ({data.meta.pending_count})
        </button>
        <button
          type="button"
          onClick={() => setTab("reminders")}
          className={`rounded-lg py-2 text-xs font-semibold transition-colors tabular-nums ${
            tab === "reminders"
              ? "bg-[var(--accent)] text-white"
              : "text-[var(--muted)] hover:text-[var(--ink)]"
          }`}
        >
          ตั้งเตือน ({reminders.meta.active_count})
        </button>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-xl bg-[var(--alert-soft)] px-3 py-2 text-xs text-[var(--alert)]"
        >
          {error}
        </p>
      )}

      {notice && (
        <p
          role="status"
          className="rounded-xl border border-[var(--accent)]/30 bg-[var(--accent)]/5 px-3 py-2 text-xs text-[var(--accent)]"
        >
          {notice}
        </p>
      )}

      {tab === "tasks" ? (
        <>
          {data.pending.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-5 py-10 text-center">
              <p className="text-sm font-semibold text-[var(--ink)]">
                ไม่มีรายการค้างอยู่ตอนนี้
              </p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                เมื่อของใช้ลดลงถึงจุดเตือน หรือถึงวันครบกำหนดของที่ตั้งเตือนไว้ จะขึ้นที่นี่อัตโนมัติ
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                ต้องดำเนินการ ({data.pending.length})
              </h2>
              {data.pending.map((task) => renderTaskCard(task, false))}
            </div>
          )}

          {data.snoozed.length > 0 && (
            <div className="space-y-3 pt-2">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                พักไว้ชั่วคราว ({data.snoozed.length})
              </h2>
              {data.snoozed.map((task) => renderTaskCard(task, true))}
            </div>
          )}
        </>
      ) : (
        <>
          {reminders.reminders.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-5 py-10 text-center">
              <p className="text-sm font-semibold text-[var(--ink)]">
                ยังไม่มีการแจ้งเตือนกำหนดเอง
              </p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                กดปุ่ม &ldquo;+ ตั้งเตือน&rdquo; ด้านบน เพื่อเพิ่มวันจ่ายบัตรเครดิต ค่าเน็ต หรือล้างแอร์
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {activeReminders.length > 0 && (
                <div className="space-y-3">
                  <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                    เปิดใช้งาน ({activeReminders.length})
                  </h2>
                  {activeReminders.map((r) => renderReminderCard(r))}
                </div>
              )}
              {pausedReminders.length > 0 && (
                <div className="space-y-3 pt-1">
                  <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                    ปิด / เสร็จสิ้นแล้ว ({pausedReminders.length})
                  </h2>
                  {pausedReminders.map((r) => renderReminderCard(r))}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {restockTask && (
        <StockInSheet
          item={restockTask.item}
          onClose={() => setRestockTask(null)}
          onCompleted={(result) => {
            const title = restockTask.task.title;
            setRestockTask(null);
            setNotice(
              `เติมสต็อก ${result.item.name} (+${result.transaction.base_qty_delta} ${result.item.base_unit}) เรียบร้อยแล้ว — "${title}"`
            );
            void reload();
          }}
        />
      )}

      {showReminderSheet && (
        <ReminderFormSheet
          editingReminder={editingReminder}
          onClose={() => {
            setShowReminderSheet(false);
            setEditingReminder(null);
          }}
          onSaved={(saved) => {
            setShowReminderSheet(false);
            setEditingReminder(null);
            setNotice(
              editingReminder
                ? `บันทึกการแก้ไข "${saved.title}" เรียบร้อย`
                : `ตั้งเตือน "${saved.title}" เรียบร้อยแล้ว`
            );
            void reload();
          }}
        />
      )}
    </section>
  );
}
