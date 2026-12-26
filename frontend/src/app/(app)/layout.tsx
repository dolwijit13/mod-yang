import { cookies } from "next/headers";
import { BottomNav } from "@/components/BottomNav";
import { backendFetch } from "@/lib/backend";
import { sessionCookieName } from "@/lib/cookies";
import { requireServerUser } from "@/lib/server-auth";

export const maxDuration = 60;

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireServerUser();
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookieName())?.value;

  let pendingCount = 0;
  if (token) {
    try {
      const res = await backendFetch("/api/v1/checklist", { token });
      if (res.ok) {
        const data = (await res.json()) as { meta?: { pending_count?: number } };
        pendingCount = data.meta?.pending_count ?? 0;
      }
    } catch {
      // Keep badge at 0 if checklist count fails transiently
    }
  }

  return (
    <div className="mx-auto min-h-dvh max-w-md bg-[var(--bg)] pb-24">
      <header className="sticky top-0 z-10 flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface)] px-4 py-3">
        <div>
          <p className="text-base font-semibold leading-tight text-[var(--ink)]">
            หมดยัง
          </p>
          <p className="text-[11px] text-[var(--muted)]">mod-yang</p>
        </div>
        <span className="truncate pl-4 text-xs text-[var(--muted)]">
          {user.name || user.email}
        </span>
      </header>
      <main className="px-4 py-5">{children}</main>
      <BottomNav initialPendingCount={pendingCount} />
    </div>
  );
}
