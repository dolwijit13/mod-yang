export function StockSkeleton() {
  return (
    <section
      aria-busy="true"
      aria-label="กำลังโหลดข้อมูล"
      className="space-y-4 animate-pulse"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-2">
          <div className="h-6 w-32 rounded-lg bg-[var(--border)]/70" />
          <div className="h-3.5 w-44 rounded bg-[var(--border)]/50" />
        </div>
        <div className="h-9 w-20 rounded-xl bg-[var(--border)]/70" />
      </div>

      <div className="h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)]" />

      <div className="flex gap-1.5 overflow-hidden pb-1">
        <div className="h-7 w-16 shrink-0 rounded-lg bg-[var(--border)]/60" />
        <div className="h-7 w-20 shrink-0 rounded-lg bg-[var(--border)]/45" />
        <div className="h-7 w-16 shrink-0 rounded-lg bg-[var(--border)]/45" />
        <div className="h-7 w-20 shrink-0 rounded-lg bg-[var(--border)]/45" />
      </div>

      <div className="space-y-2.5">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4"
          >
            <div className="min-w-0 flex-1 space-y-2">
              <div className="h-4 w-36 rounded bg-[var(--border)]/70" />
              <div className="h-3 w-24 rounded bg-[var(--border)]/50" />
            </div>
            <div className="flex shrink-0 gap-2">
              <div className="h-10 w-10 rounded-xl bg-[var(--border)]/50" />
              <div className="h-10 w-12 rounded-xl bg-[var(--border)]/70" />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function ChecklistSkeleton() {
  return (
    <section
      aria-busy="true"
      aria-label="กำลังโหลดข้อมูล"
      className="space-y-4 animate-pulse"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-2">
          <div className="h-6 w-40 rounded-lg bg-[var(--border)]/70" />
          <div className="h-3.5 w-52 rounded bg-[var(--border)]/50" />
        </div>
        <div className="h-8 w-20 rounded-xl bg-[var(--border)]/70" />
      </div>

      <div className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1">
        <div className="h-8 rounded-lg bg-[var(--border)]/65" />
        <div className="h-8 rounded-lg bg-[var(--bg)]" />
      </div>

      <div className="space-y-3">
        {[0, 1, 2].map((idx) => (
          <div
            key={idx}
            className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4"
          >
            <div className="space-y-2">
              <div className="h-4 w-24 rounded bg-[var(--border)]/50" />
              <div className="h-4 w-44 rounded bg-[var(--border)]/70" />
              <div className="h-3 w-36 rounded bg-[var(--border)]/45" />
            </div>
            <div className="flex gap-2">
              <div className="h-8 flex-1 rounded-xl bg-[var(--border)]/60" />
              <div className="h-8 w-16 rounded-xl bg-[var(--border)]/45" />
              <div className="h-8 w-14 rounded-xl bg-[var(--border)]/45" />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function StatsSkeleton() {
  return (
    <section
      aria-busy="true"
      aria-label="กำลังโหลดข้อมูล"
      className="space-y-4 animate-pulse"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="space-y-1.5">
          <div className="h-6 w-36 rounded-lg bg-[var(--border)]/70" />
          <div className="h-3 w-40 rounded bg-[var(--border)]/50" />
        </div>
        <div className="h-8 w-28 rounded-xl border border-[var(--border)] bg-[var(--surface)]" />
      </div>

      <div className="h-16 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5">
        <div className="h-full rounded-xl bg-[var(--bg)]" />
      </div>

      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="mb-3 h-3 w-24 rounded bg-[var(--border)]/50" />
        <div className="grid grid-cols-2 gap-3">
          <div className="h-24 rounded-xl bg-[var(--bg)]" />
          <div className="h-24 rounded-xl bg-[var(--bg)]" />
        </div>
      </div>

      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="mb-4 h-4 w-44 rounded bg-[var(--border)]/60" />
        <div className="grid grid-cols-6 items-end gap-2 pt-4">
          {[48, 72, 40, 88, 60, 76].map((h, idx) => (
            <div key={idx} className="flex flex-col items-center gap-2">
              <div className="flex items-end gap-0.5">
                <div className="w-3 rounded-t-sm bg-[var(--border)]/65" style={{ height: h }} />
                <div
                  className="w-3 rounded-t-sm bg-[var(--border)]/40"
                  style={{ height: Math.max(24, h - 18) }}
                />
              </div>
              <div className="h-2.5 w-6 rounded bg-[var(--border)]/45" />
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="h-4 w-36 rounded bg-[var(--border)]/60" />
        <div className="h-3 w-full rounded-full bg-[var(--border)]/45" />
        <div className="h-3 w-4/5 rounded-full bg-[var(--border)]/35" />
      </div>
    </section>
  );
}

export function SettingsSkeleton() {
  return (
    <section
      aria-busy="true"
      aria-label="กำลังโหลดข้อมูล"
      className="space-y-5 animate-pulse"
    >
      <div className="space-y-2">
        <div className="h-6 w-36 rounded-lg bg-[var(--border)]/70" />
        <div className="h-4 w-56 rounded bg-[var(--border)]/50" />
      </div>

      <div className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
        {[0, 1, 2, 3].map((idx) => (
          <div key={idx} className="space-y-1.5 px-4 py-3">
            <div className="h-3 w-20 rounded bg-[var(--border)]/45" />
            <div className="h-4 w-40 rounded bg-[var(--border)]/70" />
          </div>
        ))}
      </div>

      <div className="h-36 rounded-2xl border border-[var(--border)] bg-[var(--surface)]" />
      <div className="h-32 rounded-2xl border border-[var(--border)] bg-[var(--surface)]" />
    </section>
  );
}
