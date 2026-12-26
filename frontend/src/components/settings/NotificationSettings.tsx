"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { apiFetch } from "@/lib/client-api";
import { detectDeviceLabel, urlBase64ToUint8Array } from "@/lib/push-utils";
import type { PushSubscriptionInfo } from "@/lib/types";

interface NotificationSettingsProps {
  initialTimezone: string;
  initialDailyNotifyTime: string;
  initialNotifyOnZero: boolean;
}

const TIMEZONES = ["Asia/Bangkok", "Asia/Singapore", "Asia/Tokyo", "UTC"];

const emptySubscribe = () => () => {};
const getPushSupportedSnapshot = () =>
  typeof window !== "undefined" &&
  "serviceWorker" in navigator &&
  "PushManager" in window;

export function NotificationSettings({
  initialTimezone,
  initialDailyNotifyTime,
  initialNotifyOnZero,
}: NotificationSettingsProps) {
  const [timezone, setTimezone] = useState(initialTimezone);
  const [dailyTime, setDailyTime] = useState(initialDailyNotifyTime);
  const [notifyOnZero, setNotifyOnZero] = useState(initialNotifyOnZero);

  const [vapidConfigured, setVapidConfigured] = useState<boolean | null>(null);
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [subscriptions, setSubscriptions] = useState<PushSubscriptionInfo[]>([]);
  const pushSupported = useSyncExternalStore(
    emptySubscribe,
    getPushSupportedSnapshot,
    () => false
  );
  const [currentEndpoint, setCurrentEndpoint] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadPushState = useCallback(async () => {
    try {
      const [keyRes, subsRes] = await Promise.all([
        apiFetch("/api/v1/push/vapid_public_key"),
        apiFetch("/api/v1/push/subscriptions"),
      ]);
      if (keyRes.ok) {
        const body = (await keyRes.json()) as {
          configured: boolean;
          public_key: string | null;
        };
        setVapidConfigured(body.configured);
        setPublicKey(body.public_key);
      }
      if (subsRes.ok) {
        const body = (await subsRes.json()) as {
          subscriptions: PushSubscriptionInfo[];
        };
        setSubscriptions(body.subscriptions);
      }
    } catch {
      // Ignore transient network error
    }
  }, []);

  useEffect(() => {
    let active = true;

    Promise.all([
      apiFetch("/api/v1/push/vapid_public_key"),
      apiFetch("/api/v1/push/subscriptions"),
    ])
      .then(async ([keyRes, subsRes]) => {
        if (!active) return;
        if (keyRes.ok) {
          const body = (await keyRes.json()) as {
            configured: boolean;
            public_key: string | null;
          };
          setVapidConfigured(body.configured);
          setPublicKey(body.public_key);
        }
        if (subsRes.ok) {
          const body = (await subsRes.json()) as {
            subscriptions: PushSubscriptionInfo[];
          };
          setSubscriptions(body.subscriptions);
        }
      })
      .catch(() => {});

    if (pushSupported) {
      navigator.serviceWorker.ready
        .then((reg) => reg.pushManager.getSubscription())
        .then((sub) => {
          if (active) setCurrentEndpoint(sub?.endpoint ?? null);
        })
        .catch(() => {});
    }

    return () => {
      active = false;
    };
  }, [pushSupported]);

  async function handleSaveSettings(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);

    try {
      const res = await apiFetch("/api/v1/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          settings: {
            timezone,
            daily_notify_time: dailyTime,
            notify_on_zero: notifyOnZero,
          },
        }),
      });
      if (!res.ok) {
        setError("บันทึกการตั้งค่าไม่สำเร็จ");
        return;
      }
      setMessage("บันทึกการตั้งค่าการแจ้งเตือนแล้ว");
    } catch {
      setError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
    } finally {
      setBusy(false);
    }
  }

  async function handleEnablePush() {
    if (!pushSupported || !publicKey) return;
    setBusy(true);
    setError(null);
    setMessage(null);

    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setError("ยังไม่ได้รับอนุญาตให้ส่งแจ้งเตือนจากเบราว์เซอร์");
        return;
      }

      const registration = await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        });
      }

      const json = subscription.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        setError("ข้อมูล Push subscription ไม่สมบูรณ์");
        return;
      }

      const res = await apiFetch("/api/v1/push/subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subscription: {
            endpoint: json.endpoint,
            device_label: detectDeviceLabel(),
            keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
          },
        }),
      });

      if (!res.ok) {
        setError("ลงทะเบียนอุปกรณ์รับแจ้งเตือนไม่สำเร็จ");
        return;
      }

      setCurrentEndpoint(json.endpoint);
      setMessage("เปิดรับ Android Web Push เรียบร้อยแล้ว");
      await loadPushState();
    } catch {
      setError("เปิดรับการแจ้งเตือนไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  async function handleDisablePush() {
    if (!pushSupported) return;
    setBusy(true);
    setError(null);
    setMessage(null);

    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      const endpoint = subscription?.endpoint ?? currentEndpoint;

      if (subscription) {
        await subscription.unsubscribe();
      }

      if (endpoint) {
        await apiFetch("/api/v1/push/subscriptions", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint }),
        });
      }

      setCurrentEndpoint(null);
      setMessage("ปิดรับแจ้งเตือนบนอุปกรณ์นี้แล้ว");
      await loadPushState();
    } catch {
      setError("ปิดรับแจ้งเตือนไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  async function handleTestPush() {
    setBusy(true);
    setError(null);
    setMessage(null);

    try {
      const res = await apiFetch("/api/v1/push/test", { method: "POST" });
      const body = (await res.json()) as {
        sent?: number;
        error?: { message?: string };
      };
      if (!res.ok) {
        setError(body.error?.message || "ส่งแจ้งเตือนทดสอบไม่สำเร็จ");
        return;
      }
      setMessage(`ส่งแจ้งเตือนทดสอบแล้ว (${body.sent ?? 0} อุปกรณ์)`);
    } catch {
      setError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
      <h2 className="text-sm font-semibold text-[var(--ink)]">
        การแจ้งเตือน (Android Web Push)
      </h2>

      {vapidConfigured === false && (
        <p className="rounded-xl bg-[var(--bg)] px-3 py-2 text-xs text-[var(--muted)]">
          เซิร์ฟเวอร์ยังไม่ได้ตั้งค่า <code>VAPID_PUBLIC_KEY</code> /{" "}
          <code>VAPID_PRIVATE_KEY</code> (รัน{" "}
          <code>bundle exec rake webpush:generate_vapid_keys</code> แล้วเพิ่มลง{" "}
          <code>backend/.env</code>)
        </p>
      )}

      <form onSubmit={handleSaveSettings} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs text-[var(--muted)]">
              เวลาแจ้งเตือนรายวัน
            </label>
            <input
              type="time"
              required
              value={dailyTime}
              onChange={(e) => setDailyTime(e.target.value)}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-[var(--muted)]">
              Timezone
            </label>
            <select
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm"
            >
              {TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--ink)]">
          <input
            type="checkbox"
            checked={notifyOnZero}
            onChange={(e) => setNotifyOnZero(e.target.checked)}
            className="h-4 w-4 accent-[var(--accent)]"
          />
          แจ้งเตือนทันทีเมื่อของลดเหลือ 0 (นอกเหนือจากรอบเช้าประจำวัน)
        </label>

        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] py-2 text-xs font-semibold text-[var(--ink)] disabled:opacity-50"
        >
          บันทึกเวลาแจ้งเตือน
        </button>
      </form>

      <div className="space-y-2 border-t border-[var(--border)] pt-3">
        {!pushSupported ? (
          <p className="text-xs text-[var(--muted)]">
            เบราว์เซอร์นี้ไม่รองรับ Web Push (แนะนำเปิดและติดตั้งผ่าน Chrome บน Android)
          </p>
        ) : currentEndpoint ? (
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy || !vapidConfigured}
              onClick={() => void handleTestPush()}
              className="flex-1 rounded-xl bg-[var(--accent)] py-2.5 text-xs font-semibold text-white disabled:opacity-50"
            >
              ทดสอบแจ้งเตือน (Test Push)
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleDisablePush()}
              className="rounded-xl border border-[var(--border)] px-3 py-2.5 text-xs text-[var(--muted)]"
            >
              ปิดรับ
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={busy || !vapidConfigured}
            onClick={() => void handleEnablePush()}
            className="w-full rounded-xl bg-[var(--accent)] py-2.5 text-xs font-semibold text-white disabled:opacity-50"
          >
            เปิดรับการแจ้งเตือนบนอุปกรณ์นี้
          </button>
        )}

        {subscriptions.length > 0 && (
          <div className="pt-1">
            <p className="text-[11px] font-medium text-[var(--muted)]">
              อุปกรณ์ที่เชื่อมต่อ ({subscriptions.length})
            </p>
            <ul className="mt-1 space-y-1">
              {subscriptions.map((sub) => (
                <li
                  key={sub.id}
                  className="flex items-center justify-between rounded-lg bg-[var(--bg)] px-2.5 py-1.5 text-[11px] text-[var(--ink)]"
                >
                  <span className="truncate">{sub.device_label || "Web Browser"}</span>
                  <span className="text-[var(--muted)]">{sub.endpoint_host}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {error && (
        <p role="alert" className="text-xs text-[var(--alert)]">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="text-xs text-[var(--accent)]">
          {message}
        </p>
      )}
    </div>
  );
}
