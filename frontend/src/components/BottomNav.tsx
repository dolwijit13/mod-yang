"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV_ITEMS = [
  { href: "/", label: "Stock", thai: "สต็อก" },
  { href: "/checklist", label: "Checklist", thai: "ต้องซื้อ" },
  { href: "/stats", label: "Stats", thai: "สถิติ" },
  { href: "/settings", label: "Settings", thai: "ตั้งค่า" },
] as const;

export function BottomNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-0 left-0 right-0 z-20 border-t border-[var(--border)] bg-[var(--surface)]"
    >
      <div className="mx-auto grid max-w-md grid-cols-4">
        {NAV_ITEMS.map((item) => {
          const active =
            item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);

          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex min-h-16 flex-col items-center justify-center gap-0.5 px-2 text-xs transition-colors ${
                active
                  ? "font-semibold text-[var(--accent)]"
                  : "font-medium text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
            >
              <span className="text-[13px] leading-tight">{item.thai}</span>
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
