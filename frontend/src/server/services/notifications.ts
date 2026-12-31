import { and, asc, desc, eq, inArray, isNull, lte, or, sql } from "drizzle-orm";
import type { PushSubscriptionInfo } from "@/lib/types";
import { getDb, type Db } from "../db/client";
import {
  alertTasks,
  notificationLogs,
  pushSubscriptions,
  users,
  type AlertTaskRow,
  type UserRow,
} from "../db/schema";
import { NotFoundError, ValidationError } from "../errors";
import { serializePushSubscription } from "../serializers";
import { formatLocalDate } from "../time";
import { syncDueCustomReminders } from "./alerts-sync";
import {
  deliverWebPush,
  isVapidConfigured,
  SubscriptionExpiredError,
  type WebPushDeliverFn,
  type WebPushPayload,
} from "./web-push";

function validateHttpsEndpoint(raw: unknown): string {
  const endpoint = typeof raw === "string" ? raw.trim() : "";
  if (!endpoint || endpoint.length > 2048) {
    throw new ValidationError("Endpoint must be a valid HTTPS URL");
  }
  let parsed: URL;
  try {
    parsed = new URL(endpoint);
  } catch {
    throw new ValidationError("Endpoint must be a valid HTTPS URL");
  }
  if (parsed.protocol !== "https:" || !parsed.host) {
    throw new ValidationError("Endpoint must be a valid HTTPS URL");
  }
  return endpoint;
}

function validateRequiredKey(raw: unknown, label: string, maxLen: number): string {
  const val = typeof raw === "string" ? raw.trim() : "";
  if (!val || val.length > maxLen) {
    throw new ValidationError(`Invalid ${label}`);
  }
  return val;
}

function normalizeDeviceLabel(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  if (trimmed.length > 120) {
    throw new ValidationError("Device label is too long");
  }
  return trimmed;
}

export async function listPushSubscriptions(
  userId: number,
  options: { db?: Db } = {}
): Promise<PushSubscriptionInfo[]> {
  const db = options.db ?? getDb();
  const rows = await db
    .select()
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.user_id, userId))
    .orderBy(desc(pushSubscriptions.updated_at));
  return rows.map(serializePushSubscription);
}

export async function upsertPushSubscription(
  userId: number,
  input: {
    endpoint?: unknown;
    device_label?: unknown;
    keys?: { p256dh?: unknown; auth?: unknown } | null;
  },
  options: { db?: Db; now?: Date } = {}
): Promise<{ subscription: PushSubscriptionInfo; created: boolean }> {
  const db = options.db ?? getDb();
  const now = options.now ?? new Date();

  const endpoint = validateHttpsEndpoint(input.endpoint);
  const p256dh = validateRequiredKey(input.keys?.p256dh, "p256dh key", 512);
  const auth = validateRequiredKey(input.keys?.auth, "auth key", 256);
  const deviceLabel = normalizeDeviceLabel(input.device_label);

  const [existing] = await db
    .select()
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.endpoint, endpoint))
    .limit(1);

  if (existing) {
    const [updated] = await db
      .update(pushSubscriptions)
      .set({
        user_id: userId,
        p256dh_key: p256dh,
        auth_key: auth,
        device_label: deviceLabel,
        last_seen_at: now,
        updated_at: now,
      })
      .where(eq(pushSubscriptions.id, existing.id))
      .returning();

    return {
      subscription: serializePushSubscription(updated ?? existing),
      created: false,
    };
  }

  const [created] = await db
    .insert(pushSubscriptions)
    .values({
      user_id: userId,
      endpoint,
      p256dh_key: p256dh,
      auth_key: auth,
      device_label: deviceLabel,
      last_seen_at: now,
      created_at: now,
      updated_at: now,
    })
    .returning();

  if (!created) throw new Error("Failed to save push subscription");

  return {
    subscription: serializePushSubscription(created),
    created: true,
  };
}

export async function deletePushSubscription(
  userId: number,
  params: { endpoint?: string | null; id?: number | null },
  options: { db?: Db } = {}
): Promise<void> {
  const db = options.db ?? getDb();
  const endpoint = params.endpoint?.trim() ?? "";

  if (endpoint) {
    await db
      .delete(pushSubscriptions)
      .where(and(eq(pushSubscriptions.user_id, userId), eq(pushSubscriptions.endpoint, endpoint)));
    return;
  }

  if (params.id !== null && params.id !== undefined) {
    const deleted = await db
      .delete(pushSubscriptions)
      .where(and(eq(pushSubscriptions.user_id, userId), eq(pushSubscriptions.id, params.id)))
      .returning({ id: pushSubscriptions.id });

    if (deleted.length === 0) {
      throw new NotFoundError();
    }
  }
}

export async function sendTestPush(
  user: Pick<UserRow, "id" | "timezone">,
  options: { db?: Db; deliver?: WebPushDeliverFn; now?: Date } = {}
): Promise<{ sent: number; expired_removed: number }> {
  if (!isVapidConfigured()) {
    throw new ValidationError("ยังไม่ได้ตั้งค่า VAPID keys บนเซิร์ฟเวอร์", "vapid_not_configured");
  }

  const db = options.db ?? getDb();
  const deliver = options.deliver ?? deliverWebPush;
  const now = options.now ?? new Date();

  const subs = await db
    .select()
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.user_id, user.id));

  if (subs.length === 0) {
    throw new ValidationError("ยังไม่มีอุปกรณ์ที่เปิดรับแจ้งเตือน", "no_subscriptions");
  }

  const localToday = formatLocalDate(now, user.timezone);
  const payload: WebPushPayload = {
    title: "ทดสอบแจ้งเตือน (หมดยัง)",
    body: "Android Web Push ใช้งานได้ปกติแล้ว",
    url: "/checklist",
  };

  let sent = 0;
  let expiredRemoved = 0;

  for (const sub of subs) {
    try {
      await deliver(sub, payload);
      await db.insert(notificationLogs).values({
        user_id: user.id,
        push_subscription_id: sub.id,
        dispatch_date: localToday,
        dispatch_kind: "test",
        task_count: 0,
        status: "sent",
        sent_at: now,
        created_at: now,
        updated_at: now,
      });
      sent += 1;
    } catch (err) {
      if (err instanceof SubscriptionExpiredError) {
        await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, sub.id));
        expiredRemoved += 1;
      } else {
        await db.insert(notificationLogs).values({
          user_id: user.id,
          push_subscription_id: sub.id,
          dispatch_date: localToday,
          dispatch_kind: "test",
          task_count: 0,
          status: "failed",
          error_code: "delivery_error",
          sent_at: now,
          created_at: now,
          updated_at: now,
        });
      }
    }
  }

  return { sent, expired_removed: expiredRemoved };
}

export function buildGroupedDailyPayload(dueTasks: AlertTaskRow[]): WebPushPayload {
  const hasRepeat = dueTasks.some((task) => task.notify_count > 0);
  const hasLowStock = dueTasks.some((task) => task.source_type === "low_stock");
  const hasReminder = dueTasks.some((task) => task.source_type === "custom_reminder");
  const count = dueTasks.length;

  let title: string;
  if (hasLowStock && !hasReminder) {
    title = hasRepeat
      ? `เตือนซ้ำ: ยังเหลือ ${count} รายการต้องซื้อ`
      : `ของใกล้หมด ${count} รายการ`;
  } else if (!hasLowStock && hasReminder) {
    title = hasRepeat
      ? `เตือนซ้ำ: ยังเหลือ ${count} รายการต้องทำ`
      : `แจ้งเตือน ${count} รายการ`;
  } else {
    title = hasRepeat
      ? `เตือนซ้ำ: ยังเหลือ ${count} รายการต้องจัดการ`
      : `รายการต้องจัดการ ${count} รายการ`;
  }

  const previewNames = dueTasks.slice(0, 3).map((task) => task.title.replace(/^ซื้อ\s+/, ""));
  const extra = count - previewNames.length;
  let body = previewNames.join(", ");
  if (extra > 0) {
    body = `${body} และอีก ${extra} รายการ`;
  }

  return { title, body, url: "/checklist" };
}

export interface DispatchDailySummary {
  users_processed: number;
  sent: number;
  skipped: number;
  failed: number;
  expired_removed: number;
}

export async function dispatchDailyNotifications(
  options: { force?: boolean; now?: Date; db?: Db; deliver?: WebPushDeliverFn } = {}
): Promise<DispatchDailySummary> {
  const db = options.db ?? getDb();
  const deliver = options.deliver ?? deliverWebPush;
  const now = options.now ?? new Date();
  const force = Boolean(options.force);

  const summary: DispatchDailySummary = {
    users_processed: 0,
    sent: 0,
    skipped: 0,
    failed: 0,
    expired_removed: 0,
  };

  const allUsers = await db.select().from(users).orderBy(asc(users.id));

  for (const user of allUsers) {
    summary.users_processed += 1;
    const localToday = formatLocalDate(now, user.timezone);

    if (!force) {
      const [alreadySent] = await db
        .select({ id: notificationLogs.id })
        .from(notificationLogs)
        .where(
          and(
            eq(notificationLogs.user_id, user.id),
            eq(notificationLogs.dispatch_kind, "daily"),
            eq(notificationLogs.dispatch_date, localToday),
            eq(notificationLogs.status, "sent")
          )
        )
        .limit(1);

      if (alreadySent) {
        summary.skipped += 1;
        continue;
      }
    }

    await syncDueCustomReminders(db, user.id, localToday, now);

    const dueTasks = await db
      .select()
      .from(alertTasks)
      .where(
        and(
          eq(alertTasks.user_id, user.id),
          eq(alertTasks.status, "pending"),
          or(isNull(alertTasks.snoozed_until), lte(alertTasks.snoozed_until, localToday))
        )
      )
      .orderBy(desc(alertTasks.notify_count), asc(alertTasks.created_at), asc(alertTasks.id));

    if (dueTasks.length === 0) {
      summary.skipped += 1;
      continue;
    }

    const subs = await db
      .select()
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.user_id, user.id));

    if (subs.length === 0) {
      await db.insert(notificationLogs).values({
        user_id: user.id,
        dispatch_date: localToday,
        dispatch_kind: "daily",
        task_count: dueTasks.length,
        status: "skipped",
        error_code: "no_subscriptions",
        sent_at: now,
        created_at: now,
        updated_at: now,
      });
      summary.skipped += 1;
      continue;
    }

    if (!isVapidConfigured()) {
      await db.insert(notificationLogs).values({
        user_id: user.id,
        dispatch_date: localToday,
        dispatch_kind: "daily",
        task_count: dueTasks.length,
        status: "skipped",
        error_code: "vapid_not_configured",
        sent_at: now,
        created_at: now,
        updated_at: now,
      });
      summary.skipped += 1;
      continue;
    }

    const payload = buildGroupedDailyPayload(dueTasks);
    let userSentCount = 0;

    for (const sub of subs) {
      try {
        await deliver(sub, payload);
        await db.insert(notificationLogs).values({
          user_id: user.id,
          push_subscription_id: sub.id,
          dispatch_date: localToday,
          dispatch_kind: "daily",
          task_count: dueTasks.length,
          status: "sent",
          sent_at: now,
          created_at: now,
          updated_at: now,
        });
        userSentCount += 1;
        summary.sent += 1;
      } catch (err) {
        if (err instanceof SubscriptionExpiredError) {
          await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, sub.id));
          summary.expired_removed += 1;
          await db.insert(notificationLogs).values({
            user_id: user.id,
            push_subscription_id: null,
            dispatch_date: localToday,
            dispatch_kind: "daily",
            task_count: dueTasks.length,
            status: "failed",
            error_code: "subscription_expired",
            sent_at: now,
            created_at: now,
            updated_at: now,
          });
          summary.failed += 1;
        } else {
          await db.insert(notificationLogs).values({
            user_id: user.id,
            push_subscription_id: sub.id,
            dispatch_date: localToday,
            dispatch_kind: "daily",
            task_count: dueTasks.length,
            status: "failed",
            error_code: "delivery_error",
            sent_at: now,
            created_at: now,
            updated_at: now,
          });
          summary.failed += 1;
        }
      }
    }

    if (userSentCount > 0) {
      const taskIds = dueTasks.map((t) => t.id);
      await db
        .update(alertTasks)
        .set({
          notify_count: sql`${alertTasks.notify_count} + 1`,
          last_notified_on: localToday,
          updated_at: now,
        })
        .where(inArray(alertTasks.id, taskIds));
    }
  }

  return summary;
}
