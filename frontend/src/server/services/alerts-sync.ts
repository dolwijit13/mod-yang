import { and, count, eq, isNull, lte, or, sql } from "drizzle-orm";
import type { DbExecutor } from "../db/client";
import {
  alertTasks,
  customReminders,
  type AlertTaskRow,
  type CustomReminderRow,
  type ItemRow,
  type UserRow,
} from "../db/schema";
import { isPgUniqueViolation } from "../errors";
import { formatQty, toNumber } from "../numbers";
import { isReminderDueOn } from "../serializers";
import { formatDDMMYYYY, formatLocalDate } from "../time";

const RECURRENCE_LABELS: Record<string, string> = {
  once: "ครั้งเดียว",
  weekly: "รายสัปดาห์",
  monthly: "รายเดือน",
  yearly: "รายปี",
};

function buildLowStockDetail(item: ItemRow): string {
  const current = toNumber(item.current_stock);
  const min = toNumber(item.min_stock);
  if (current <= 0) {
    return `หมดแล้ว (เหลือ 0 ${item.base_unit})`;
  }
  return `เหลือ ${formatQty(current)} ${item.base_unit} (เตือนเมื่อ ≤ ${formatQty(min)})`;
}

function buildCustomReminderDetail(reminder: CustomReminderRow): string {
  const label = RECURRENCE_LABELS[reminder.recurrence] ?? reminder.recurrence;
  const parts = [`ครบกำหนด ${formatDDMMYYYY(reminder.next_due_date)}`, label];
  if (reminder.note && reminder.note.trim()) {
    const note = reminder.note.trim();
    parts.push(note.length > 120 ? `${note.slice(0, 117)}...` : note);
  }
  return parts.join(" · ");
}

export async function syncLowStockTask(
  db: DbExecutor,
  item: ItemRow,
  now = new Date()
): Promise<AlertTaskRow | null> {
  const [pendingTask] = await db
    .select()
    .from(alertTasks)
    .where(
      and(
        eq(alertTasks.user_id, item.user_id),
        eq(alertTasks.source_type, "low_stock"),
        eq(alertTasks.source_id, item.id),
        eq(alertTasks.status, "pending")
      )
    )
    .limit(1);

  const currentStock = toNumber(item.current_stock);
  const minStock = toNumber(item.min_stock);

  if (item.archived_at !== null || currentStock > minStock) {
    if (pendingTask) {
      await db
        .update(alertTasks)
        .set({ status: "completed", resolved_at: now, updated_at: now })
        .where(eq(alertTasks.id, pendingTask.id));
    }
    return null;
  }

  const title = `ซื้อ ${item.name}`;
  const detail = buildLowStockDetail(item);

  if (pendingTask) {
    if (pendingTask.title !== title || pendingTask.detail !== detail) {
      const [updated] = await db
        .update(alertTasks)
        .set({ title, detail, updated_at: now })
        .where(eq(alertTasks.id, pendingTask.id))
        .returning();
      return updated ?? pendingTask;
    }
    return pendingTask;
  }

  try {
    const [created] = await db
      .insert(alertTasks)
      .values({
        user_id: item.user_id,
        source_type: "low_stock",
        source_id: item.id,
        title,
        detail,
        status: "pending",
        created_at: now,
        updated_at: now,
      })
      .returning();
    return created ?? null;
  } catch (err) {
    if (isPgUniqueViolation(err)) {
      const [existing] = await db
        .select()
        .from(alertTasks)
        .where(
          and(
            eq(alertTasks.user_id, item.user_id),
            eq(alertTasks.source_type, "low_stock"),
            eq(alertTasks.source_id, item.id),
            eq(alertTasks.status, "pending")
          )
        )
        .limit(1);
      return existing ?? null;
    }
    throw err;
  }
}

export async function syncCustomReminderTask(
  db: DbExecutor,
  reminder: CustomReminderRow,
  localToday: string,
  now = new Date()
): Promise<AlertTaskRow | null> {
  const [pendingTask] = await db
    .select()
    .from(alertTasks)
    .where(
      and(
        eq(alertTasks.user_id, reminder.user_id),
        eq(alertTasks.source_type, "custom_reminder"),
        eq(alertTasks.source_id, reminder.id),
        eq(alertTasks.status, "pending")
      )
    )
    .limit(1);

  if (!isReminderDueOn(reminder, localToday)) {
    if (pendingTask) {
      await db
        .update(alertTasks)
        .set({ status: "dismissed", resolved_at: now, updated_at: now })
        .where(eq(alertTasks.id, pendingTask.id));
    }
    return null;
  }

  const title = reminder.title;
  const detail = buildCustomReminderDetail(reminder);

  if (pendingTask) {
    if (pendingTask.title !== title || pendingTask.detail !== detail) {
      const [updated] = await db
        .update(alertTasks)
        .set({ title, detail, updated_at: now })
        .where(eq(alertTasks.id, pendingTask.id))
        .returning();
      return updated ?? pendingTask;
    }
    return pendingTask;
  }

  try {
    const [created] = await db
      .insert(alertTasks)
      .values({
        user_id: reminder.user_id,
        source_type: "custom_reminder",
        source_id: reminder.id,
        title,
        detail,
        status: "pending",
        created_at: now,
        updated_at: now,
      })
      .returning();
    return created ?? null;
  } catch (err) {
    if (isPgUniqueViolation(err)) {
      const [existing] = await db
        .select()
        .from(alertTasks)
        .where(
          and(
            eq(alertTasks.user_id, reminder.user_id),
            eq(alertTasks.source_type, "custom_reminder"),
            eq(alertTasks.source_id, reminder.id),
            eq(alertTasks.status, "pending")
          )
        )
        .limit(1);
      return existing ?? null;
    }
    throw err;
  }
}

export async function syncDueCustomReminders(
  db: DbExecutor,
  userId: number,
  localToday: string,
  now = new Date()
): Promise<void> {
  const dueReminders = await db
    .select()
    .from(customReminders)
    .where(
      and(
        eq(customReminders.user_id, userId),
        eq(customReminders.active, true),
        sql`${customReminders.next_due_date} - ${customReminders.lead_days} <= ${localToday}::date`
      )
    );

  for (const reminder of dueReminders) {
    await syncCustomReminderTask(db, reminder, localToday, now);
  }
}

export async function getPendingChecklistCount(
  db: DbExecutor,
  user: Pick<UserRow, "id" | "timezone">,
  now = new Date()
): Promise<number> {
  const today = formatLocalDate(now, user.timezone);
  const [row] = await db
    .select({ value: count() })
    .from(alertTasks)
    .where(
      and(
        eq(alertTasks.user_id, user.id),
        eq(alertTasks.status, "pending"),
        or(isNull(alertTasks.snoozed_until), lte(alertTasks.snoozed_until, today))
      )
    );
  return Number(row?.value ?? 0);
}
