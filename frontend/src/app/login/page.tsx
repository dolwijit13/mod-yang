const ERROR_MESSAGES: Record<string, string> = {
  not_allowed: "บัญชี Google นี้ไม่ได้รับอนุญาตให้เข้าใช้งานระบบ",
  oauth_denied: "ยกเลิกการเข้าสู่ระบบด้วย Google",
  invalid_state: "คำขอเข้าสู่ระบบหมดอายุหรือไม่ถูกต้อง กรุณาลองใหม่",
  auth_failed: "ไม่สามารถเข้าสู่ระบบได้ในขณะนี้ กรุณาลองอีกครั้ง",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const errorMessage = params.error ? ERROR_MESSAGES[params.error] ?? ERROR_MESSAGES.auth_failed : null;

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-10">
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6">
        <div className="mb-6 space-y-2">
          <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--accent)] text-sm font-bold text-white">
            มย
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--ink)]">
            mod-yang (หมดยัง)
          </h1>
          <p className="text-sm leading-relaxed text-[var(--muted)]">
            ระบบติดตามของใช้ในบ้าน Checklist ของใกล้หมด และสถิติค่าใช้จ่ายรายเดือน
          </p>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-[var(--alert)]/30 bg-[var(--alert-soft)] px-4 py-3 text-sm text-[var(--alert)]"
          >
            {errorMessage}
          </div>
        )}

        <a
          href="/api/auth/google"
          className="flex min-h-12 w-full items-center justify-center rounded-xl bg-[var(--accent)] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[var(--accent-hover)]"
        >
          Sign in with Google
        </a>

        <p className="mt-4 text-center text-xs text-[var(--muted)]">
          อนุญาตเฉพาะบัญชีเจ้าของระบบที่กำหนดไว้เท่านั้น
        </p>
      </div>
    </main>
  );
}
