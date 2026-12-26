import { NextRequest, NextResponse } from "next/server";
import { applyNoStoreHeaders, backendFetch } from "@/lib/backend";
import {
  clearOAuthCookie,
  decodeOAuthStateCookie,
  oauthCookieName,
  setSessionCookies,
} from "@/lib/cookies";
import { constantTimeEqual, generateCsrfToken } from "@/lib/csrf";
import { getAppOrigin } from "@/lib/env";
import { exchangeCodeForIdToken } from "@/lib/oauth";

export const maxDuration = 60;

function loginRedirect(errorCode: string): NextResponse {
  const response = NextResponse.redirect(
    `${getAppOrigin()}/login?error=${encodeURIComponent(errorCode)}`,
    { status: 302 }
  );
  clearOAuthCookie(response);
  applyNoStoreHeaders(response.headers);
  return response;
}

export async function GET(request: NextRequest) {
  const oauthError = request.nextUrl.searchParams.get("error");
  if (oauthError) {
    return loginRedirect("oauth_denied");
  }

  const code = request.nextUrl.searchParams.get("code");
  const returnedState = request.nextUrl.searchParams.get("state");
  const rawOAuthCookie = request.cookies.get(oauthCookieName())?.value;
  const oauthState = decodeOAuthStateCookie(rawOAuthCookie);

  if (!oauthState || !code || !returnedState || !constantTimeEqual(returnedState, oauthState.state)) {
    return loginRedirect("invalid_state");
  }

  try {
    const idToken = await exchangeCodeForIdToken({
      code,
      codeVerifier: oauthState.codeVerifier,
    });

    const backendRes = await backendFetch("/api/v1/auth/google", {
      method: "POST",
      contentType: "application/json",
      userAgent: request.headers.get("user-agent"),
      body: JSON.stringify({
        id_token: idToken,
        nonce: oauthState.nonce,
      }),
    });

    if (backendRes.status === 403) {
      return loginRedirect("not_allowed");
    }

    if (!backendRes.ok) {
      return loginRedirect("auth_failed");
    }

    const data = (await backendRes.json()) as { token?: unknown };
    if (typeof data.token !== "string" || !data.token) {
      return loginRedirect("auth_failed");
    }

    const csrfToken = generateCsrfToken();
    const response = NextResponse.redirect(`${getAppOrigin()}/`, { status: 302 });
    clearOAuthCookie(response);
    setSessionCookies(response, data.token, csrfToken);
    applyNoStoreHeaders(response.headers);
    return response;
  } catch {
    return loginRedirect("auth_failed");
  }
}
