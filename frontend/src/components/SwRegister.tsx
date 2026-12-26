"use client";

import { useEffect } from "react";
import { apiFetch } from "@/lib/client-api";
import { detectDeviceLabel } from "@/lib/push-utils";

export function SwRegister() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }

    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then(async (registration) => {
        if (
          !("PushManager" in window) ||
          typeof Notification === "undefined" ||
          Notification.permission !== "granted"
        ) {
          return;
        }

        // Silently re-sync active push subscription to backend on app launch
        const existing = await registration.pushManager.getSubscription();
        if (!existing) return;

        const json = existing.toJSON();
        if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return;

        await apiFetch("/api/v1/push/subscriptions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            subscription: {
              endpoint: json.endpoint,
              device_label: detectDeviceLabel(),
              keys: {
                p256dh: json.keys.p256dh,
                auth: json.keys.auth,
              },
            },
          }),
        });
      })
      .catch(() => {
        // Service worker / silent sync errors should not block app usage
      });
  }, []);

  return null;
}
