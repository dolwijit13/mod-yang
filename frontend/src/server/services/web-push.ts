import { sendNotification } from "web-push";
import { eq } from "drizzle-orm";
import { getVapidConfig } from "@/lib/env";
import { getDb, type Db } from "../db/client";
import {
  notificationLogs,
  pushSubscriptions,
  type ItemRow,
  type PushSubscriptionRow,
  type UserRow,
} from "../db/schema";
import { formatLocalDate } from "../time";

export class WebPushNotConfiguredError extends Error {}
export class SubscriptionExpiredError extends Error {}
export class WebPushDeliveryError extends Error {}

export interface WebPushPayload {
  title: string;
  body: string;
  url: string;
}

export type WebPushDeliverFn = (
  subscription: PushSubscriptionRow,
  payload: WebPushPayload
) => Promise<void>;

export function isVapidConfigured(): boolean {
  const { publicKey, privateKey } = getVapidConfig();
  return Boolean(publicKey && privateKey);
}

export function getVapidPublicKey(): string | null {
  return getVapidConfig().publicKey;
}

export async function deliverWebPush(
  subscription: PushSubscriptionRow,
  payload: WebPushPayload
): Promise<void> {
  const { publicKey, privateKey, subject } = getVapidConfig();
  if (!publicKey || !privateKey) {
    throw new WebPushNotConfiguredError("VAPID keys are not configured");
  }

  try {
    await sendNotification(
      {
        endpoint: subscription.endpoint,
        keys: {
          p256dh: subscription.p256dh_key,
          auth: subscription.auth_key,
        },
      },
      JSON.stringify(payload),
      {
        vapidDetails: {
          subject,
          publicKey,
          privateKey,
        },
      }
    );
  } catch (err) {
    const statusCode =
      err && typeof err === "object" && "statusCode" in err
        ? Number((err as { statusCode?: unknown }).statusCode)
        : 0;

    if (statusCode === 404 || statusCode === 410) {
      throw new SubscriptionExpiredError(`Web push subscription expired (${statusCode})`);
    }

    throw new WebPushDeliveryError(
      statusCode ? `Web push failed (${statusCode})` : "Web push failed"
    );
  }
}

export async function sendZeroStockAlert(
  user: UserRow,
  item: ItemRow,
  options: { db?: Db; deliver?: WebPushDeliverFn; now?: Date } = {}
): Promise<void> {
  if (!user.notify_on_zero || !isVapidConfigured()) return;

  const db = options.db ?? getDb();
  const deliver = options.deliver ?? deliverWebPush;
  const now = options.now ?? new Date();

  try {
    const subs = await db
      .select()
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.user_id, user.id));

    if (subs.length === 0) return;

    const localDate = formatLocalDate(now, user.timezone);
    const payload: WebPushPayload = {
      title: `ของหมดแล้ว: ${item.name}`,
      body: `สต็อกเหลือ 0 ${item.base_unit} กดเพื่อเปิดรายการต้องซื้อ`,
      url: "/checklist",
    };

    for (const sub of subs) {
      try {
        await deliver(sub, payload);
        await db.insert(notificationLogs).values({
          user_id: user.id,
          push_subscription_id: sub.id,
          dispatch_date: localDate,
          dispatch_kind: "zero_stock",
          task_count: 1,
          status: "sent",
          sent_at: now,
          created_at: now,
          updated_at: now,
        });
      } catch (err) {
        if (err instanceof SubscriptionExpiredError) {
          await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, sub.id));
          await db.insert(notificationLogs).values({
            user_id: user.id,
            push_subscription_id: null,
            dispatch_date: localDate,
            dispatch_kind: "zero_stock",
            task_count: 1,
            status: "failed",
            error_code: "subscription_expired",
            sent_at: now,
            created_at: now,
            updated_at: now,
          });
        } else {
          await db.insert(notificationLogs).values({
            user_id: user.id,
            push_subscription_id: sub.id,
            dispatch_date: localDate,
            dispatch_kind: "zero_stock",
            task_count: 1,
            status: "failed",
            error_code: "delivery_error",
            sent_at: now,
            created_at: now,
            updated_at: now,
          });
        }
      }
    }
  } catch (err) {
    const errName = err instanceof Error ? err.name : "UnknownError";
    console.warn(`[push/zero-stock] skipped error=${errName}`);
  }
}
