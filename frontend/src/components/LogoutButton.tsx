"use client";

import { useState } from "react";
import { apiFetch } from "@/lib/client-api";

export function LogoutButton() {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleLogout() {
    setSubmitting(true);
    setError(null);

    try {
      const response = await apiFetch("/api/auth/logout", {
        method: "POST",
      });

      if (!response.ok) {
        setError("ออกจากระบบไม่สำเร็จ กรุณาลองอีกครั้ง");
        setSubmitting(false);
        return;
      }

      // Full reload clears in-memory React state and router cache after logout (security requirement)
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = "/login";
    } catch {
      setError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={handleLogout}
        disabled={submitting}
        className="w-full rounded-xl border border-[var(--alert)] bg-[var(--surface)] px-4 py-3 text-sm font-semibold text-[var(--alert)] transition-colors hover:bg-[var(--alert-soft)] disabled:opacity-60"
      >
        {submitting ? "กำลังออกจากระบบ..." : "ออกจากระบบ (Logout)"}
      </button>
      {error && (
        <p role="alert" className="text-xs text-[var(--alert)]">
          {error}
        </p>
      )}
    </div>
  );
}
