import { NextRequest, NextResponse } from "next/server";
import { applyNoStoreHeaders, backendFetch } from "@/lib/backend";
import {
  clearSessionCookies,
  csrfCookieName,
  sessionCookieName,
  setCsrfCookie,
} from "@/lib/cookies";
import { generateCsrfToken } from "@/lib/csrf";

export const maxDuration = 60;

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
    const backendRes = await backendFetch("/api/v1/auth/me", {
      method: "GET",
      token,
    });

    if (backendRes.status === 401) {
      const res = NextResponse.json(
        { error: { code: "unauthorized", message: "Authentication required" } },
        { status: 401 }
      );
      clearSessionCookies(res);
      applyNoStoreHeaders(res.headers);
      return res;
    }

    const bodyText = await backendRes.text();
    const response = new NextResponse(bodyText, {
      status: backendRes.status,
      headers: { "Content-Type": "application/json" },
    });

    if (backendRes.ok && !request.cookies.get(csrfCookieName())?.value) {
      setCsrfCookie(response, generateCsrfToken());
    }

    applyNoStoreHeaders(response.headers);
    return response;
  } catch {
    const res = NextResponse.json(
      { error: { code: "backend_unavailable", message: "Service temporarily unavailable" } },
      { status: 502 }
    );
    applyNoStoreHeaders(res.headers);
    return res;
  }
}
