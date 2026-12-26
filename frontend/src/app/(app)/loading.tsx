export default function AppLoading() {
  return (
    <section
      aria-busy="true"
      aria-label="กำลังโหลดข้อมูล"
      className="space-y-4 animate-pulse"
    >
      <div className="space-y-2">
        <div className="h-6 w-36 rounded-lg bg-[var(--border)]/70" />
        <div className="h-4 w-52 rounded-md bg-[var(--border)]/50" />
      </div>

      <div className="h-24 rounded-2xl border border-[var(--border)] bg-[var(--surface)]" />
      <div className="h-20 rounded-2xl border border-[var(--border)] bg-[var(--surface)]" />
      <div className="h-20 rounded-2xl border border-[var(--border)] bg-[var(--surface)]" />
      <div className="h-20 rounded-2xl border border-[var(--border)] bg-[var(--surface)]" />
    </section>
  );
}
