import fs from "node:fs";
import path from "node:path";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb, getDb, getSqlClient } from "@/server/db/client";
import {
  alertTasks,
  notificationLogs,
  pushSubscriptions,
  users,
  type UserRow,
} from "@/server/db/schema";
import {
  authenticateSession,
  issueSession,
  revokeAllSessionsForUser,
  seedDefaultCategories,
} from "@/server/services/auth";
import {
  createCategory,
  deleteCategory,
  listCategories,
  updateCategory,
} from "@/server/services/categories";
import {
  completeAlertTask,
  dismissAlertTask,
  getChecklist,
  snoozeAlertTask,
} from "@/server/services/checklist";
import {
  createItem,
  deleteOrArchiveItem,
  getItemDetail,
  listItemBrands,
  listItems,
  listItemVariants,
  suggestItems,
  updateItem,
} from "@/server/services/items";
import {
  dispatchDailyNotifications,
  listPushSubscriptions,
  upsertPushSubscription,
} from "@/server/services/notifications";
import {
  createCustomReminder,
  listCustomReminders,
} from "@/server/services/reminders";
import { updateUserSettings } from "@/server/services/settings";
import {
  getActionableInsights,
  getItemStats,
  getMonthlySummary,
  getSpendingTrends,
} from "@/server/services/stats";
import {
  recordAdjust,
  recordStockIn,
  recordStockOut,
  undoTransaction,
} from "@/server/services/stock";
import { SubscriptionExpiredError } from "@/server/services/web-push";

const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ?? "postgresql://127.0.0.1:5432/mod_yang_test";

async function canConnectToLocalTestDb(): Promise<boolean> {
  try {
    vi.stubEnv("DATABASE_URL", TEST_DB_URL);
    const client = getSqlClient();
    await client`SELECT 1`;
    return true;
  } catch {
    await closeDb().catch(() => {});
    return false;
  }
}

describe("Server Services PostgreSQL Integration (mod_yang_test)", () => {
  let dbReady = false;
  let owner: UserRow;

  beforeAll(async () => {
    dbReady = await canConnectToLocalTestDb();
    if (!dbReady) return;

    const sqlClient = getSqlClient();
    const baselinePath = path.resolve(process.cwd(), "drizzle/0000_baseline.sql");
    const baselineSql = fs.readFileSync(baselinePath, "utf8");
    await sqlClient.unsafe(baselineSql);
  });

  afterAll(async () => {
    await closeDb();
  });

  beforeEach(async () => {
    if (!dbReady) return;
    const db = getDb();
    await db.execute(
      sql`TRUNCATE TABLE notification_logs, push_subscriptions, alert_tasks, custom_reminders, stock_transactions, item_variants, item_brands, items, categories, sessions, users RESTART IDENTITY CASCADE`
    );

    const [created] = await db
      .insert(users)
      .values({
        email: "owner@example.com",
        google_sub: "sub-owner-1",
        name: "Owner",
        timezone: "Asia/Bangkok",
        daily_notify_time: "15:00",
        notify_on_zero: false,
      })
      .returning();
    owner = created!;
  });

  it("handles sessions sliding/absolute TTL, touch window, and revokeAll", async (ctx) => {
    if (!dbReady) return ctx.skip();
    const db = getDb();
    const t0 = new Date("2026-12-01T00:00:00Z");

    const { rawToken } = await issueSession(db, owner.id, {
      userAgent: "TestAgent",
      now: t0,
    });

    const auth1 = await authenticateSession(rawToken, { db, now: t0 });
    expect(auth1?.user.id).toBe(owner.id);

    // 2 hours later: sliding window touches expires_at
    const t2 = new Date("2026-12-01T02:00:00Z");
    const auth2 = await authenticateSession(rawToken, { db, now: t2 });
    expect(auth2).not.toBeNull();
    expect(auth2!.session.last_used_at?.toISOString()).toBe(t2.toISOString());

    // Revoke all
    await revokeAllSessionsForUser(owner.id, { db, now: t2 });
    const auth3 = await authenticateSession(rawToken, { db, now: t2 });
    expect(auth3).toBeNull();
  });

  it("seeds default categories and supports CRUD", async (ctx) => {
    if (!dbReady) return ctx.skip();
    const db = getDb();

    await seedDefaultCategories(db, owner.id);
    const seeded = await listCategories(owner.id, { db });
    expect(seeded.length).toBe(5);

    const custom = await createCategory(owner.id, { name: "สัตว์เลี้ยง" }, { db });
    expect(custom.sort_order).toBe(6);

    const updated = await updateCategory(owner.id, custom.id, { name: "แมว" }, { db });
    expect(updated.name).toBe("แมว");

    await deleteCategory(owner.id, custom.id, { db });
    const afterDelete = await listCategories(owner.id, { db });
    expect(afterDelete.length).toBe(5);
  });

  it("executes stock mutations, brand/variant resolution, undo, and low-stock alert sync", async (ctx) => {
    if (!dbReady) return ctx.skip();
    const db = getDb();

    const item = await createItem(
      owner.id,
      {
        name: "ทิชชู่",
        base_unit: "ม้วน",
        default_pack_unit: "แพ็ค",
        default_pack_size: 6,
        min_stock: 2,
        initial_stock: 1,
        price_status: "known",
        total_price: 20,
        brand_name: "Scott",
        variant_name: "Extra",
      },
      { db }
    );

    expect(item.current_stock).toBe(1);
    expect(item.stock_status).toBe("low");

    // Low-stock alert task should have been created automatically
    const checklist1 = await getChecklist(owner, { db });
    expect(checklist1.meta.pending_count).toBe(1);
    expect(checklist1.pending[0]?.title).toBe("ซื้อ ทิชชู่");

    // Brands & variants lookup
    const brands = await listItemBrands(owner.id, item.id, "sco", { db });
    expect(brands.length).toBe(1);
    const variants = await listItemVariants(owner.id, brands[0]!.id, "ext", { db });
    expect(variants.length).toBe(1);

    // Stock in using pack (1 pack = 6 rolls -> stock = 7) resolves low-stock task!
    const stockIn = await recordStockIn(
      owner.id,
      item.id,
      { input_qty: 1, use_pack: true, price_status: "known", total_price: 90 },
      { db }
    );
    expect(stockIn.item.current_stock).toBe(7);
    expect(stockIn.transaction.unit_price).toBe(15);

    const checklist2 = await getChecklist(owner, { db });
    expect(checklist2.meta.pending_count).toBe(0);

    // Stock out 1 -> stock = 6, then undo -> stock = 7
    const stockOut = await recordStockOut(owner, item.id, { input_qty: 1 }, { db });
    expect(stockOut.item.current_stock).toBe(6);

    const undone = await undoTransaction(owner.id, stockOut.transaction.id, { db });
    expect(undone.item.current_stock).toBe(7);
    expect(undone.transaction.undone_at).not.toBeNull();

    // Adjust to 2 -> triggers low stock again
    const adjusted = await recordAdjust(owner.id, item.id, { new_stock: 2 }, { db });
    expect(adjusted.item.current_stock).toBe(2);
    expect(adjusted.item.stock_status).toBe("low");

    const detail = await getItemDetail(owner.id, item.id, { db });
    expect(detail.transactions.length).toBe(4);
    expect(detail.transactions[0]?.undoable).toBe(true);

    // Suggest + list + archive + permanent delete
    const suggested = await suggestItems(owner.id, "ทิช", { db });
    expect(suggested.length).toBe(1);

    await updateItem(owner.id, item.id, { archived: true }, { db });
    const activeList = await listItems(owner.id, {}, { db });
    expect(activeList.meta.total_active).toBe(0);

    const delRes = await deleteOrArchiveItem(owner.id, item.id, "true", { db });
    expect(delRes).toEqual({ status: "deleted" });
  });

  it("handles custom reminders, checklist snooze/complete/dismiss, and daily push idempotency", async (ctx) => {
    if (!dbReady) return ctx.skip();
    const db = getDb();
    const now = new Date("2026-12-10T08:02:00Z"); // 15:02 Asia/Bangkok

    vi.stubEnv("VAPID_PUBLIC_KEY", "test-pub-key");
    vi.stubEnv("VAPID_PRIVATE_KEY", "test-priv-key");

    const created = await createCustomReminder(
      owner,
      {
        title: "จ่ายค่าเน็ต",
        recurrence: "monthly",
        next_due_date: "2026-12-12",
        lead_days: 3,
      },
      { db, now }
    );
    expect(created.reminder.is_due).toBe(true);
    expect(created.task).not.toBeNull();

    // Register two push subscriptions (one valid, one will expire 410)
    await upsertPushSubscription(
      owner.id,
      {
        endpoint: "https://fcm.googleapis.com/fcm/send/ok-1",
        keys: { p256dh: "p1", auth: "a1" },
        device_label: "Pixel",
      },
      { db, now }
    );
    await upsertPushSubscription(
      owner.id,
      {
        endpoint: "https://fcm.googleapis.com/fcm/send/expired-2",
        keys: { p256dh: "p2", auth: "a2" },
        device_label: "Old Phone",
      },
      { db, now }
    );

    const deliver = vi.fn(async (sub: { endpoint: string }) => {
      if (sub.endpoint.includes("expired-2")) {
        throw new SubscriptionExpiredError("410 Gone");
      }
    });

    const dispatch1 = await dispatchDailyNotifications({ db, now, deliver });
    expect(dispatch1).toEqual({
      users_processed: 1,
      sent: 1,
      skipped: 0,
      failed: 1,
      expired_removed: 1,
    });

    // Expired subscription removed
    const remainingSubs = await listPushSubscriptions(owner.id, { db });
    expect(remainingSubs.length).toBe(1);

    // Second dispatch same day is idempotent (skipped)
    const dispatch2 = await dispatchDailyNotifications({ db, now, deliver });
    expect(dispatch2.skipped).toBe(1);
    expect(dispatch2.sent).toBe(0);

    // Task notify_count incremented to 1
    const [taskRow] = await db.select().from(alertTasks);
    expect(taskRow?.notify_count).toBe(1);
    expect(taskRow?.last_notified_on).toBe("2026-12-10");

    // Snooze -> appears in snoozed bucket
    await snoozeAlertTask(owner, created.task!.id, 2, { db, now });
    const checklistSnoozed = await getChecklist(owner, { db, now });
    expect(checklistSnoozed.meta.pending_count).toBe(0);
    expect(checklistSnoozed.meta.snoozed_count).toBe(1);

    // Complete -> advances monthly reminder to 2027-01-12
    const completed = await completeAlertTask(owner, created.task!.id, null, { db, now });
    expect(completed.task.status).toBe("completed");
    expect(completed.reminder?.next_due_date).toBe("2027-01-12");

    // Also test dismiss + settings update
    const onceCreated = await createCustomReminder(
      owner,
      { title: "ทิ้งขยะชิ้นใหญ่", recurrence: "once", next_due_date: "2026-12-10", lead_days: 0 },
      { db, now }
    );
    const dismissed = await dismissAlertTask(owner, onceCreated.task!.id, { db, now });
    expect(dismissed.task.status).toBe("dismissed");
    expect(dismissed.reminder?.active).toBe(false);

    const remindersList = await listCustomReminders(owner, { db, now });
    expect(remindersList.meta.total_count).toBe(2);

    const updatedProfile = await updateUserSettings(
      owner,
      { timezone: "Asia/Tokyo", daily_notify_time: "08:30", notify_on_zero: true },
      { db, now }
    );
    expect(updatedProfile.timezone).toBe("Asia/Tokyo");
    expect(updatedProfile.notify_on_zero).toBe(true);

    // Verify notification_logs written
    const logs = await db.select().from(notificationLogs);
    expect(logs.length).toBe(2);
    const subs = await db.select().from(pushSubscriptions);
    expect(subs.length).toBe(1);
  });

  it("computes monthly summary, trends, insights, and item stats accurately", async (ctx) => {
    if (!dbReady) return ctx.skip();
    const db = getDb();
    const now = new Date("2026-12-20T05:00:00Z"); // 12:00 Asia/Bangkok

    const cat = await createCategory(owner.id, { name: "ครัว" }, { db, now });
    const item = await createItem(
      owner.id,
      { name: "น้ำยาล้างจาน", category_id: cat.id, base_unit: "ขวด", min_stock: 1 },
      { db, now: new Date("2026-11-01T00:00:00Z") }
    );

    // Previous month purchase: 2 bottles @ 50 total (25/bottle)
    await recordStockIn(
      owner.id,
      item.id,
      {
        input_qty: 2,
        price_status: "known",
        total_price: 50,
        occurred_at: "2026-11-15T05:00:00Z",
        brand_name: "Sunlight",
      },
      { db, now }
    );

    // Current month purchase: 2 bottles @ 60 total (30/bottle) -> +20% price change
    await recordStockIn(
      owner.id,
      item.id,
      {
        input_qty: 2,
        price_status: "known",
        total_price: 60,
        occurred_at: "2026-12-05T05:00:00Z",
        brand_name: "Sunlight",
      },
      { db, now }
    );

    // Current month usage: 1 bottle out -> estimated usage cost = 30
    await recordStockOut(
      owner,
      item.id,
      { input_qty: 1, occurred_at: "2026-12-10T05:00:00Z" },
      { db, now }
    );

    const monthly = await getMonthlySummary(owner, { month: "2026-12", now, db });
    expect(monthly.total_spend).toBe(60);
    expect(monthly.previous_month_spend).toBe(50);
    expect(monthly.mom_delta).toBe(10);
    expect(monthly.mom_percent).toBe(20);
    expect(monthly.total_usage_cost).toBe(30);
    expect(monthly.by_category[0]?.category_name).toBe("ครัว");

    const trends = await getSpendingTrends(owner, { months: 2, now, db });
    expect(trends.months.map((m) => m.month)).toEqual(["2026-11", "2026-12"]);
    expect(trends.months[0]?.total_spend).toBe(50);
    expect(trends.months[1]?.total_spend).toBe(60);
    expect(trends.months[1]?.estimated_usage_cost).toBe(30);

    const insights = await getActionableInsights(owner, { now, db });
    expect(insights.price_changes.length).toBe(1);
    expect(insights.price_changes[0]?.delta_percent).toBe(20);
    expect(insights.runout_predictions.length).toBe(1);

    const itemStats = await getItemStats(owner, item.id, {
      month: "2026-12",
      months: 2,
      now,
      db,
    });
    expect(itemStats.month_summary.total_spend).toBe(60);
    expect(itemStats.month_summary.estimated_usage_cost).toBe(30);
    expect(itemStats.by_brand.length).toBe(1);
    expect(itemStats.recent_purchases.length).toBe(2);
    expect(itemStats.recent_purchases[0]?.delta_percent).toBe(20);
  });
});
