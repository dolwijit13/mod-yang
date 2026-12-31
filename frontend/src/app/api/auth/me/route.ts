import { NextRequest, NextResponse } from "next/server";
import { applyNoStoreHeaders } from "@/lib/backend";
import {
  clearSessionCookies,
  csrfCookieName,
  sessionCookieName,
  setCsrfCookie,
} from "@/lib/cookies";
import { generateCsrfToken } from "@/lib/csrf";
import { getDb } from "@/server/db/client";
import { serializeUserProfile } from "@/server/serializers";
import {
  getPendingChecklistCount,
  syncDueCustomReminders,
} from "@/server/services/alerts-sync";
import { authenticateSession } from "@/server/services/auth";
import { formatLocalDate } from "@/server/time";

export async function GET(request: NextRequest) {
  const token = request.cookies.get(sessionCookieName())?.value;
  if (!token) {
    const res = NextResponse.json(
      { error: { code: "unauthorized", message: "Authentication required" } },
      { status: 401 }
    );
    applyNoStoreHeaders(res.headers);
    return res;
  }

  try {
    const auth = await authenticateSession(token);
    if (!auth) {
      const res = NextResponse.json(
        { error: { code: "unauthorized", message: "Authentication required" } },
        { status: 401 }
      );
      clearSessionCookies(res);
      applyNoStoreHeaders(res.headers);
      return res;
    }

    const db = getDb();
    const now = new Date();
    const today = formatLocalDate(now, auth.user.timezone);
    await syncDueCustomReminders(db, auth.user.id, today, now);
    const pendingChecklistCount = await getPendingChecklistCount(db, auth.user, now);

    const response = NextResponse.json(
      {
        user: serializeUserProfile(auth.user),
        pending_checklist_count: pendingChecklistCount,
      },
      { status: 200 }
    );

    if (!request.cookies.get(csrfCookieName())?.value) {
      setCsrfCookie(response, generateCsrfToken());
    }

    applyNoStoreHeaders(response.headers);
    return response;
  } catch (err) {
    const errName = err instanceof Error ? err.name : "UnknownError";
    console.error(`[auth/me] error=${errName}`);
    const res = NextResponse.json(
      { error: { code: "backend_unavailable", message: "Service temporarily unavailable" } },
      { status: 502 }
    );
    applyNoStoreHeaders(res.headers);
    return res;
  }
}
