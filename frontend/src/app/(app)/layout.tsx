import { BottomNav } from "@/components/BottomNav";
import { getServerAuth } from "@/lib/server-auth";

export const maxDuration = 60;

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, pendingChecklistCount } = await getServerAuth();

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
      <BottomNav initialPendingCount={pendingChecklistCount} />
    </div>
  );
}
