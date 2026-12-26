export default function StockPage() {
  return (
    <section className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[var(--ink)]">
          ของใช้ในบ้าน (Stock)
        </h1>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Phase 0 เชื่อมต่อระบบ Authentication และ PWA shell เรียบร้อยแล้ว
        </p>
      </div>

      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <p className="text-sm font-semibold text-[var(--ink)]">ถัดไป: Phase 1A</p>
        <p className="mt-1 text-sm leading-relaxed text-[var(--muted)]">
          หน้านี้จะรองรับรายการของใช้, ปุ่ม One-Tap -1 พร้อม Undo 5 วินาที, Stock-In แปลงหน่วย,
          ราคา N/A / ฟรี 0฿ และประวัติ Ledger
        </p>
      </div>
    </section>
  );
}
