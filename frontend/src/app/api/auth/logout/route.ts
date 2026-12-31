import { NextRequest, NextResponse } from "next/server";
import { applyNoStoreHeaders } from "@/lib/backend";
import { clearSessionCookies, sessionCookieName } from "@/lib/cookies";
import { validateCsrf } from "@/lib/csrf";
import { revokeAllSessionsByRawToken } from "@/server/services/auth";

export async function POST(request: NextRequest) {
  if (!validateCsrf(request)) {
    const res = NextResponse.json(
      { error: { code: "csrf_invalid", message: "Invalid CSRF token" } },
      { status: 403 }
    );
    applyNoStoreHeaders(res.headers);
    return res;
  }

  const token = request.cookies.get(sessionCookieName())?.value;
  if (token) {
    try {
      await revokeAllSessionsByRawToken(token);
    } catch {
      // Clear browser session cookies even if DB revoke fails transiently
    }
  }

  const response = NextResponse.json({ status: "logged_out" }, { status: 200 });
  clearSessionCookies(response);
  applyNoStoreHeaders(response.headers);
  return response;
}
