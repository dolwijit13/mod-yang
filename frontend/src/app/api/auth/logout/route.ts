import { NextRequest, NextResponse } from "next/server";
import { applyNoStoreHeaders, backendFetch } from "@/lib/backend";
import { clearSessionCookies, sessionCookieName } from "@/lib/cookies";
import { validateCsrf } from "@/lib/csrf";

export const maxDuration = 60;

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
      await backendFetch("/api/v1/auth/logout", {
        method: "POST",
        token,
      });
    } catch {
      // Clear browser session cookies even if upstream revoke times out
    }
  }

  const response = NextResponse.json({ status: "logged_out" }, { status: 200 });
  clearSessionCookies(response);
  applyNoStoreHeaders(response.headers);
  return response;
}
