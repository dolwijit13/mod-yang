export default function ChecklistPage() {
  return (
    <section className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[var(--ink)]">
          รายการต้องซื้อ (Checklist)
        </h1>
        <p className="mt-1 text-sm text-[var(--muted)]">
          รายการของใกล้หมดและระบบเตือนซ้ำทุกเช้า (Daily Re-notify)
        </p>
      </div>

      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <p className="text-sm font-semibold text-[var(--ink)]">ถัดไป: Phase 1B</p>
        <p className="mt-1 text-sm leading-relaxed text-[var(--muted)]">
          รองรับ Restock &amp; Check off ใน flow เดียว, Snooze 1/3/7 วัน, Dismiss และ Android Web Push
        </p>
      </div>
    </section>
  );
}
