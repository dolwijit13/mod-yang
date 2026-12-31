import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type {
  AlertTask,
  ChecklistResponse,
  CustomReminder,
  Item,
  StockTransaction,
} from "@/lib/types";
import { getDb, type Db, type DbExecutor } from "../db/client";
import {
  alertTasks,
  categories,
  customReminders,
  items,
  type AlertTaskRow,
  type CustomReminderRow,
  type UserRow,
} from "../db/schema";
import { NotFoundError, ValidationError } from "../errors";
import {
  isAlertTaskSnoozed,
  isReminderDueOn,
  serializeAlertTask,
  serializeCustomReminder,
  serializeItem,
} from "../serializers";
import { addDaysToIsoDate, formatLocalDate } from "../time";
import { syncDueCustomReminders } from "./alerts-sync";
import { advanceReminderAfterInTx } from "./reminders";
import { recordStockIn, type StockInInput } from "./stock";

async function advanceCustomReminderIfApplicable(
  tx: DbExecutor,
  userId: number,
  task: AlertTaskRow,
  today: string,
  now: Date
): Promise<CustomReminderRow | null> {
  if (task.source_type !== "custom_reminder") return null;

  const [lockedReminder] = await tx
    .select()
    .from(customReminders)
    .where(and(eq(customReminders.id, task.source_id), eq(customReminders.user_id, userId)))
    .for("update");

  if (!lockedReminder) return null;

  if (isReminderDueOn(lockedReminder, today)) {
    return advanceReminderAfterInTx(tx, lockedReminder, today, now);
  }
  return lockedReminder;
}

export async function getChecklist(
  user: Pick<UserRow, "id" | "timezone">,
  options: { db?: Db; now?: Date } = {}
): Promise<ChecklistResponse> {
  const db = options.db ?? getDb();
  const now = options.now ?? new Date();
  const today = formatLocalDate(now, user.timezone);

  await syncDueCustomReminders(db, user.id, today, now);

  const allPending = await db
    .select()
    .from(alertTasks)
    .where(and(eq(alertTasks.user_id, user.id), eq(alertTasks.status, "pending")))
    .orderBy(desc(alertTasks.notify_count), asc(alertTasks.created_at), asc(alertTasks.id));

  const lowStockIds = [
    ...new Set(allPending.filter((t) => t.source_type === "low_stock").map((t) => t.source_id)),
  ];
  const reminderIds = [
    ...new Set(
      allPending.filter((t) => t.source_type === "custom_reminder").map((t) => t.source_id)
    ),
  ];

  const [itemRows, reminderRows] = await Promise.all([
    lowStockIds.length > 0
      ? db
          .select({ item: items, categoryName: categories.name })
          .from(items)
          .leftJoin(categories, eq(items.category_id, categories.id))
          .where(and(eq(items.user_id, user.id), inArray(items.id, lowStockIds)))
      : Promise.resolve([]),
    reminderIds.length > 0
      ? db
          .select()
          .from(customReminders)
          .where(and(eq(customReminders.user_id, user.id), inArray(customReminders.id, reminderIds)))
      : Promise.resolve([]),
  ]);

  const itemsById = new Map<number, Item>();
  for (const row of itemRows) {
    itemsById.set(row.item.id, serializeItem(row.item, row.categoryName ?? null));
  }

  const remindersById = new Map<number, CustomReminder>();
  for (const row of reminderRows) {
    remindersById.set(row.id, serializeCustomReminder(row, today));
  }

  const pendingList: AlertTask[] = [];
  const snoozedList: AlertTask[] = [];

  for (const task of allPending) {
    const item = task.source_type === "low_stock" ? (itemsById.get(task.source_id) ?? null) : null;
    const reminder =
      task.source_type === "custom_reminder" ? (remindersById.get(task.source_id) ?? null) : null;
    const payload = serializeAlertTask(task, { item, reminder, referenceDate: today });
    if (isAlertTaskSnoozed(task, today)) {
      snoozedList.push(payload);
    } else {
      pendingList.push(payload);
    }
  }

  return {
    pending: pendingList,
    snoozed: snoozedList,
    meta: {
      pending_count: pendingList.length,
      snoozed_count: snoozedList.length,
      total_open: pendingList.length + snoozedList.length,
    },
  };
}

export async function completeAlertTask(
  user: Pick<UserRow, "id" | "timezone">,
  taskId: number,
  stockInInput?: StockInInput | null,
  options: { db?: Db; now?: Date } = {}
): Promise<{
  task: AlertTask;
  reminder?: CustomReminder;
  item?: Item;
  transaction?: StockTransaction;
}> {
  const db = options.db ?? getDb();
  const now = options.now ?? new Date();
  const today = formatLocalDate(now, user.timezone);

  const [initialTask] = await db
    .select()
    .from(alertTasks)
    .where(and(eq(alertTasks.id, taskId), eq(alertTasks.user_id, user.id)))
    .limit(1);

  if (!initialTask) throw new NotFoundError();

  let stockInResult: { item: Item; transaction: StockTransaction } | null = null;
  if (stockInInput && initialTask.source_type === "low_stock") {
    stockInResult = await recordStockIn(user.id, initialTask.source_id, stockInInput, { db, now });
  }

  const { finalTask, reminderRow } = await db.transaction(async (tx) => {
    const [freshTask] = await tx
      .select()
      .from(alertTasks)
      .where(and(eq(alertTasks.id, taskId), eq(alertTasks.user_id, user.id)))
      .limit(1);

    if (!freshTask) throw new NotFoundError();

    let updatedTask = freshTask;
    if (freshTask.status === "pending") {
      const [updated] = await tx
        .update(alertTasks)
        .set({ status: "completed", resolved_at: now, updated_at: now })
        .where(eq(alertTasks.id, freshTask.id))
        .returning();
      if (updated) updatedTask = updated;
    }

    const reminder = await advanceCustomReminderIfApplicable(tx, user.id, updatedTask, today, now);
    return { finalTask: updatedTask, reminderRow: reminder };
  });

  const serializedReminder = reminderRow ? serializeCustomReminder(reminderRow, today) : undefined;
  const payload: {
    task: AlertTask;
    reminder?: CustomReminder;
    item?: Item;
    transaction?: StockTransaction;
  } = {
    task: serializeAlertTask(finalTask, {
      reminder: serializedReminder ?? null,
      referenceDate: today,
    }),
  };

  if (serializedReminder) {
    payload.reminder = serializedReminder;
  }
  if (stockInResult) {
    payload.item = stockInResult.item;
    payload.transaction = stockInResult.transaction;
  }

  return payload;
}

export async function snoozeAlertTask(
  user: Pick<UserRow, "id" | "timezone">,
  taskId: number,
  rawDays: unknown,
  options: { db?: Db; now?: Date } = {}
): Promise<{ task: AlertTask }> {
  const db = options.db ?? getDb();
  const now = options.now ?? new Date();
  const today = formatLocalDate(now, user.timezone);

  const days = Number.parseInt(String(rawDays ?? ""), 10);
  if (!Number.isInteger(days) || days < 1 || days > 30) {
    throw new ValidationError("จำนวนวันที่เลื่อนต้องอยู่ระหว่าง 1 ถึง 30 วัน");
  }

  const snoozedUntil = addDaysToIsoDate(today, days);
  const [updated] = await db
    .update(alertTasks)
    .set({ snoozed_until: snoozedUntil, updated_at: now })
    .where(and(eq(alertTasks.id, taskId), eq(alertTasks.user_id, user.id)))
    .returning();

  if (!updated) throw new NotFoundError();

  return {
    task: serializeAlertTask(updated, { referenceDate: today }),
  };
}

export async function dismissAlertTask(
  user: Pick<UserRow, "id" | "timezone">,
  taskId: number,
  options: { db?: Db; now?: Date } = {}
): Promise<{ task: AlertTask; reminder?: CustomReminder }> {
  const db = options.db ?? getDb();
  const now = options.now ?? new Date();
  const today = formatLocalDate(now, user.timezone);

  const { finalTask, reminderRow } = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(alertTasks)
      .where(and(eq(alertTasks.id, taskId), eq(alertTasks.user_id, user.id)))
      .limit(1);

    if (!existing) throw new NotFoundError();

    const [updated] = await tx
      .update(alertTasks)
      .set({ status: "dismissed", resolved_at: now, updated_at: now })
      .where(eq(alertTasks.id, existing.id))
      .returning();

    const resolvedTask = updated ?? existing;
    const reminder = await advanceCustomReminderIfApplicable(tx, user.id, resolvedTask, today, now);
    return { finalTask: resolvedTask, reminderRow: reminder };
  });

  const serializedReminder = reminderRow ? serializeCustomReminder(reminderRow, today) : undefined;
  const payload: { task: AlertTask; reminder?: CustomReminder } = {
    task: serializeAlertTask(finalTask, {
      reminder: serializedReminder ?? null,
      referenceDate: today,
    }),
  };
  if (serializedReminder) {
    payload.reminder = serializedReminder;
  }
  return payload;
}
