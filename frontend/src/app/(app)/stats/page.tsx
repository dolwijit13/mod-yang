export default function StatsPage() {
  return (
    <section className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[var(--ink)]">
          สถิติรายเดือน (Stats)
        </h1>
        <p className="mt-1 text-sm text-[var(--muted)]">
          สรุปยอดซื้อจริง, กราฟแยกหมวด และ Actionable Insights
        </p>
      </div>

      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <p className="text-sm font-semibold text-[var(--ink)]">ถัดไป: Phase 1C</p>
        <p className="mt-1 text-sm leading-relaxed text-[var(--muted)]">
          รองรับ MoM %, Burn Rate คาดการณ์วันหมด, เปรียบเทียบราคาต่อหน่วย และนับรายการ N/A แยกชัดเจน
        </p>
      </div>
    </section>
  );
}
