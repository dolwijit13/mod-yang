import { and, asc, desc, eq } from "drizzle-orm";
import type { AlertTask, CustomReminder, CustomRemindersResponse } from "@/lib/types";
import { getDb, type Db, type DbExecutor } from "../db/client";
import { alertTasks, customReminders, type CustomReminderRow, type UserRow } from "../db/schema";
import { NotFoundError, ValidationError } from "../errors";
import { parseBooleanParam } from "../http";
import {
  isReminderDueOn,
  serializeAlertTask,
  serializeCustomReminder,
} from "../serializers";
import {
  addDaysToIsoDate,
  addMonthsToIsoDate,
  addYearsToIsoDate,
  formatLocalDate,
  parseIsoDateStrict,
} from "../time";
import { syncCustomReminderTask, syncDueCustomReminders } from "./alerts-sync";

const ALLOWED_RECURRENCES = new Set(["once", "weekly", "monthly", "yearly"]);

export function computeNextDueDate(
  reminder: Pick<CustomReminderRow, "recurrence" | "next_due_date">,
  referenceDate: string
): string | null {
  if (reminder.recurrence === "once") return null;

  let step = 1;
  while (step <= 10000) {
    let candidate: string;
    switch (reminder.recurrence) {
      case "weekly":
        candidate = addDaysToIsoDate(reminder.next_due_date, step * 7);
        break;
      case "monthly":
        candidate = addMonthsToIsoDate(reminder.next_due_date, step);
        break;
      case "yearly":
        candidate = addYearsToIsoDate(reminder.next_due_date, step);
        break;
      default:
        return null;
    }
    if (candidate > referenceDate) {
      return candidate;
    }
    step += 1;
  }
  return null;
}

export async function advanceReminderAfterInTx(
  tx: DbExecutor,
  reminder: CustomReminderRow,
  referenceDate: string,
  now: Date
): Promise<CustomReminderRow> {
  if (reminder.recurrence === "once") {
    const [updated] = await tx
      .update(customReminders)
      .set({ active: false, updated_at: now })
      .where(eq(customReminders.id, reminder.id))
      .returning();
    return updated ?? { ...reminder, active: false, updated_at: now };
  }

  const nextDue = computeNextDueDate(reminder, referenceDate);
  if (!nextDue) return reminder;

  const [updated] = await tx
    .update(customReminders)
    .set({ next_due_date: nextDue, updated_at: now })
    .where(eq(customReminders.id, reminder.id))
    .returning();
  return updated ?? { ...reminder, next_due_date: nextDue, updated_at: now };
}

function validateTitle(raw: unknown): string {
  const title = typeof raw === "string" ? raw.trim() : "";
  if (!title) throw new ValidationError("กรุณาระบุชื่อรายการเตือน");
  if (title.length > 160) throw new ValidationError("ชื่อรายการเตือนต้องไม่เกิน 160 ตัวอักษร");
  return title;
}

function normalizeNote(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const note = String(raw).trim();
  if (!note) return null;
  if (note.length > 1000) throw new ValidationError("หมายเหตุต้องไม่เกิน 1000 ตัวอักษร");
  return note;
}

function validateRecurrence(raw: unknown, fallback = "once"): string {
  const val =
    raw !== undefined && raw !== null && String(raw).trim() !== ""
      ? String(raw).trim()
      : fallback;
  if (!ALLOWED_RECURRENCES.has(val)) {
    throw new ValidationError("รอบการทำซ้ำไม่ถูกต้อง");
  }
  return val;
}

function validateLeadDays(raw: unknown, recurrence: string, fallback = 0): number {
  const val =
    raw !== undefined && raw !== null && String(raw).trim() !== ""
      ? Number(String(raw).trim())
      : fallback;
  if (!Number.isInteger(val) || val < 0 || val > 30) {
    throw new ValidationError("จำนวนวันเตือนล่วงหน้าต้องอยู่ระหว่าง 0 ถึง 30 วัน");
  }
  if (recurrence === "weekly" && val > 6) {
    throw new ValidationError("เตือนล่วงหน้าสำหรับรายสัปดาห์ต้องไม่เกิน 6 วัน");
  }
  return val;
}

export async function listCustomReminders(
  user: Pick<UserRow, "id" | "timezone">,
  options: { db?: Db; now?: Date } = {}
): Promise<CustomRemindersResponse> {
  const db = options.db ?? getDb();
  const now = options.now ?? new Date();
  const today = formatLocalDate(now, user.timezone);

  await syncDueCustomReminders(db, user.id, today, now);

  const rows = await db
    .select()
    .from(customReminders)
    .where(eq(customReminders.user_id, user.id))
    .orderBy(
      desc(customReminders.active),
      asc(customReminders.next_due_date),
      asc(customReminders.id)
    );

  const reminders = rows.map((r) => serializeCustomReminder(r, today));

  return {
    reminders,
    meta: {
      active_count: rows.filter((r) => r.active).length,
      due_count: rows.filter((r) => isReminderDueOn(r, today)).length,
      total_count: rows.length,
    },
  };
}

export async function createCustomReminder(
  user: Pick<UserRow, "id" | "timezone">,
  rawInput: Record<string, unknown>,
  options: { db?: Db; now?: Date } = {}
): Promise<{ reminder: CustomReminder; task: AlertTask | null }> {
  const db = options.db ?? getDb();
  const now = options.now ?? new Date();
  const today = formatLocalDate(now, user.timezone);

  const title = validateTitle(rawInput.title);
  const note = normalizeNote(rawInput.note);
  const recurrence = validateRecurrence(rawInput.recurrence, "once");
  const nextDueDate = parseIsoDateStrict(rawInput.next_due_date);
  const leadDays = validateLeadDays(rawInput.lead_days, recurrence, 0);
  const active =
    "active" in rawInput && rawInput.active !== undefined
      ? parseBooleanParam(rawInput.active)
      : true;

  const { reminderRow, taskRow } = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(customReminders)
      .values({
        user_id: user.id,
        title,
        note,
        recurrence,
        next_due_date: nextDueDate,
        lead_days: leadDays,
        active,
        created_at: now,
        updated_at: now,
      })
      .returning();

    if (!created) throw new Error("Failed to create reminder");

    const task = await syncCustomReminderTask(tx, created, today, now);
    return { reminderRow: created, taskRow: task };
  });

  const serializedReminder = serializeCustomReminder(reminderRow, today);
  return {
    reminder: serializedReminder,
    task: taskRow
      ? serializeAlertTask(taskRow, { reminder: serializedReminder, referenceDate: today })
      : null,
  };
}

export async function updateCustomReminder(
  user: Pick<UserRow, "id" | "timezone">,
  reminderId: number,
  rawInput: Record<string, unknown>,
  options: { db?: Db; now?: Date } = {}
): Promise<{ reminder: CustomReminder; task: AlertTask | null }> {
  const db = options.db ?? getDb();
  const now = options.now ?? new Date();
  const today = formatLocalDate(now, user.timezone);

  const { reminderRow, taskRow } = await db.transaction(async (tx) => {
    const [locked] = await tx
      .select()
      .from(customReminders)
      .where(and(eq(customReminders.id, reminderId), eq(customReminders.user_id, user.id)))
      .for("update");

    if (!locked) throw new NotFoundError();

    const nextTitle = "title" in rawInput ? validateTitle(rawInput.title) : locked.title;
    const nextNote = "note" in rawInput ? normalizeNote(rawInput.note) : locked.note;
    const nextRecurrence =
      "recurrence" in rawInput
        ? validateRecurrence(rawInput.recurrence, locked.recurrence)
        : locked.recurrence;
    const nextDueDate =
      "next_due_date" in rawInput
        ? parseIsoDateStrict(rawInput.next_due_date)
        : locked.next_due_date;
    const nextLeadDays = validateLeadDays(
      "lead_days" in rawInput ? rawInput.lead_days : locked.lead_days,
      nextRecurrence,
      locked.lead_days
    );
    const nextActive =
      "active" in rawInput && rawInput.active !== undefined
        ? parseBooleanParam(rawInput.active)
        : locked.active;

    const [updated] = await tx
      .update(customReminders)
      .set({
        title: nextTitle,
        note: nextNote,
        recurrence: nextRecurrence,
        next_due_date: nextDueDate,
        lead_days: nextLeadDays,
        active: nextActive,
        updated_at: now,
      })
      .where(eq(customReminders.id, locked.id))
      .returning();

    const finalReminder = updated ?? locked;
    const task = await syncCustomReminderTask(tx, finalReminder, today, now);
    return { reminderRow: finalReminder, taskRow: task };
  });

  const serializedReminder = serializeCustomReminder(reminderRow, today);
  return {
    reminder: serializedReminder,
    task: taskRow
      ? serializeAlertTask(taskRow, { reminder: serializedReminder, referenceDate: today })
      : null,
  };
}

export async function deleteCustomReminder(
  userId: number,
  reminderId: number,
  options: { db?: Db; now?: Date } = {}
): Promise<void> {
  const db = options.db ?? getDb();
  const now = options.now ?? new Date();

  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: customReminders.id })
      .from(customReminders)
      .where(and(eq(customReminders.id, reminderId), eq(customReminders.user_id, userId)))
      .limit(1);

    if (!existing) throw new NotFoundError();

    await tx
      .update(alertTasks)
      .set({ status: "dismissed", resolved_at: now, updated_at: now })
      .where(
        and(
          eq(alertTasks.user_id, userId),
          eq(alertTasks.source_type, "custom_reminder"),
          eq(alertTasks.source_id, reminderId),
          eq(alertTasks.status, "pending")
        )
      );

    await tx
      .delete(customReminders)
      .where(and(eq(customReminders.id, reminderId), eq(customReminders.user_id, userId)));
  });
}
