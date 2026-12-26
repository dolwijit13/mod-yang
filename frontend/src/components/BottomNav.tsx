"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/client-api";

const NAV_ITEMS = [
  { href: "/", label: "Stock", thai: "สต็อก" },
  { href: "/checklist", label: "Checklist", thai: "เช็กลิสต์" },
  { href: "/stats", label: "Stats", thai: "สถิติ" },
  { href: "/settings", label: "Settings", thai: "ตั้งค่า" },
] as const;

interface BottomNavProps {
  initialPendingCount?: number;
}

export function BottomNav({ initialPendingCount = 0 }: BottomNavProps) {
  const pathname = usePathname();
  const [pendingCount, setPendingCount] = useState(initialPendingCount);

  useEffect(() => {
    function handleChecklistChanged(event: Event) {
      const detail = (event as CustomEvent<{ pendingCount?: number }>).detail;
      if (typeof detail?.pendingCount === "number") {
        setPendingCount(detail.pendingCount);
        return;
      }

      apiFetch("/api/v1/checklist")
        .then(async (res) => {
          if (!res.ok) return;
          const body = (await res.json()) as { meta?: { pending_count?: number } };
          if (typeof body.meta?.pending_count === "number") {
            setPendingCount(body.meta.pending_count);
          }
        })
        .catch(() => {
          // Ignore transient badge refresh errors
        });
    }

    window.addEventListener("mod-yang:checklist-changed", handleChecklistChanged);
    return () => {
      window.removeEventListener("mod-yang:checklist-changed", handleChecklistChanged);
    };
  }, []);

  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-0 left-0 right-0 z-20 border-t border-[var(--border)] bg-[var(--surface)]"
    >
      <div className="mx-auto grid max-w-md grid-cols-4">
        {NAV_ITEMS.map((item) => {
          const active =
            item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          const showBadge = item.href === "/checklist" && pendingCount > 0;

          return (
            <Link
              key={item.href}
              href={item.href}
              className={`relative flex min-h-16 flex-col items-center justify-center gap-0.5 px-2 text-xs transition-colors ${
                active
                  ? "font-semibold text-[var(--accent)]"
                  : "font-medium text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
            >
              <span className="relative text-[13px] leading-tight">
                {item.thai}
                {showBadge && (
                  <span
                    aria-label={`${pendingCount} รายการต้องจัดการ`}
                    className="absolute -right-5 -top-2 inline-flex min-w-4 items-center justify-center rounded-full bg-[var(--alert)] px-1 text-[10px] font-bold leading-4 text-white tabular-nums"
                  >
                    {pendingCount > 99 ? "99+" : pendingCount}
                  </span>
                )}
              </span>
              <span className="text-[11px] leading-tight opacity-80">{item.label}</span>
              <span
                aria-hidden="true"
                className={`mt-1 h-0.5 w-6 rounded-full ${
                  active ? "bg-[var(--accent)]" : "bg-transparent"
                }`}
              />
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
