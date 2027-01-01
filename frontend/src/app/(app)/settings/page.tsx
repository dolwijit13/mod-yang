import { Suspense } from "react";
import { LogoutButton } from "@/components/LogoutButton";
import { CategoryManager } from "@/components/settings/CategoryManager";
import { NotificationSettings } from "@/components/settings/NotificationSettings";
import { SettingsSkeleton } from "@/components/ui/PageSkeletons";
import { getServerAuth } from "@/lib/server-auth";
import type { Category } from "@/lib/types";
import { listCategories } from "@/server/services/categories";

async function SettingsContent() {
  const { user, userRow } = await getServerAuth();

  let categories: Category[] = [];
  try {
    categories = await listCategories(userRow.id);
  } catch (err) {
    console.error(
      "[settings/page] load_failed",
      err instanceof Error ? err.message : String(err)
    );
  }

  return (
    <section className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[var(--ink)]">
          ตั้งค่า (Settings)
        </h1>
        <p className="mt-1 text-sm text-[var(--muted)]">
          บัญชีผู้ใช้งาน หมวดหมู่ของใช้ และการตั้งค่าการแจ้งเตือน
        </p>
      </div>

      <div className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
        <div className="px-4 py-3">
          <p className="text-xs text-[var(--muted)]">ชื่อ</p>
          <p className="mt-0.5 text-sm font-medium text-[var(--ink)]">
            {user.name || "-"}
          </p>
        </div>
        <div className="px-4 py-3">
          <p className="text-xs text-[var(--muted)]">Google Account</p>
          <p className="mt-0.5 text-sm font-medium text-[var(--ink)]">{user.email}</p>
        </div>
        <div className="flex items-center justify-between px-4 py-3">
          <span className="text-xs text-[var(--muted)]">Timezone</span>
          <span className="text-sm font-medium text-[var(--ink)]">{user.timezone}</span>
        </div>
        <div className="flex items-center justify-between px-4 py-3">
          <span className="text-xs text-[var(--muted)]">เวลาแจ้งเตือนรายวัน</span>
          <span className="text-sm font-medium text-[var(--ink)]">
            {user.daily_notify_time}
          </span>
        </div>
      </div>

      <NotificationSettings
        initialTimezone={user.timezone}
        initialDailyNotifyTime={user.daily_notify_time}
        initialNotifyOnZero={user.notify_on_zero}
      />

      <CategoryManager initialCategories={categories} />

      <LogoutButton />
    </section>
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<SettingsSkeleton />}>
      <SettingsContent />
    </Suspense>
  );
}
