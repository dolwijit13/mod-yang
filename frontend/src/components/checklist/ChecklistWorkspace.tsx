"use client";

import { useCallback, useState } from "react";
import { StockInSheet } from "@/components/stock/StockInSheet";
import { apiFetch } from "@/lib/client-api";
import { notifyChecklistChanged } from "@/lib/push-utils";
import { formatShortDate } from "@/lib/stock-format";
import type { AlertTask, ChecklistResponse, Item } from "@/lib/types";

interface ChecklistWorkspaceProps {
  initialData: ChecklistResponse;
}

export function ChecklistWorkspace({ initialData }: ChecklistWorkspaceProps) {
  const [data, setData] = useState<ChecklistResponse>(initialData);
  const [busyTaskId, setBusyTaskId] = useState<number | null>(null);
  const [restockTask, setRestockTask] = useState<{ task: AlertTask; item: Item } | null>(null);
  const [snoozeTaskId, setSnoozeTaskId] = useState<number | null>(null);
  const [dismissTaskId, setDismissTaskId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const res = await apiFetch("/api/v1/checklist");
      if (!res.ok) return;
      const body = (await res.json()) as ChecklistResponse;
      setData(body);
      notifyChecklistChanged();
    } catch {
      // Keep current list visible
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
      setNotice(`ทำเครื่องหมาย "${task.title}" เสร็จแล้ว`);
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

  function renderTaskCard(task: AlertTask, isSnoozed: boolean) {
    const busy = busyTaskId === task.id;
    const isZero = task.item && task.item.current_stock <= 0;

    return (
      <article
        key={task.id}
        className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="text-[15px] font-semibold text-[var(--ink)]">{task.title}</h3>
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
            <span className="text-[var(--alert)]">ข้ามรายการนี้โดยไม่เติมสต็อก?</span>
            <div className="flex gap-1.5">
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

  return (
    <section className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[var(--ink)]">
          รายการต้องซื้อ (Checklist)
        </h1>
        <p className="mt-1 text-sm text-[var(--muted)]">
          ถ้ายังไม่กดจัดการ ระบบจะส่ง Web Push เตือนซ้ำทุกเช้าจนกว่าจะเติมสต็อกหรือติ๊กปิด
        </p>
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-[var(--alert-soft)] px-3 py-2 text-xs text-[var(--alert)]">
          {error}
        </p>
      )}

      {notice && (
        <p role="status" className="rounded-xl border border-[var(--accent)]/30 bg-[var(--accent)]/5 px-3 py-2 text-xs text-[var(--accent)]">
          {notice}
        </p>
      )}

      {data.pending.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-5 py-10 text-center">
          <p className="text-sm font-semibold text-[var(--ink)]">
            ของใช้ในบ้านครบเรียบร้อย
          </p>
          <p className="mt-1 text-xs text-[var(--muted)]">
            เมื่อของรายการใดลดลงถึงจุดเริ่มเตือน จะถูกดึงเข้ามาที่นี่อัตโนมัติ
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
    </section>
  );
}
