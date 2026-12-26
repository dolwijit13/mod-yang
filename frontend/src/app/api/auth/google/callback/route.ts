import { NextRequest, NextResponse } from "next/server";
import { applyNoStoreHeaders, backendFetch } from "@/lib/backend";
import {
  clearOAuthCookie,
  decodeOAuthStateCookie,
  oauthCookieName,
  setSessionCookies,
} from "@/lib/cookies";
import { constantTimeEqual, generateCsrfToken } from "@/lib/csrf";
import { getAppOrigin, getBackendApiUrl } from "@/lib/env";
import { exchangeCodeForIdToken } from "@/lib/oauth";

export const maxDuration = 60;

function formatSafeError(err: unknown): string {
  if (!(err instanceof Error)) return "unknown_error";
  const cause = err.cause as { code?: unknown } | undefined;
  const causeCode = cause && typeof cause.code === "string" ? ` cause=${cause.code}` : "";
  return `${err.name}: ${err.message}${causeCode}`;
}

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

  let stage: "token_exchange" | "backend_fetch" = "token_exchange";

  try {
    const idToken = await exchangeCodeForIdToken({
      code,
      codeVerifier: oauthState.codeVerifier,
    });

    stage = "backend_fetch";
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
      console.error(`[auth/callback] stage=backend_status status=${backendRes.status}`);
      return loginRedirect("auth_failed");
    }

    const data = (await backendRes.json()) as { token?: unknown };
    if (typeof data.token !== "string" || !data.token) {
      console.error("[auth/callback] stage=backend_payload error=missing_token");
      return loginRedirect("auth_failed");
    }

    const csrfToken = generateCsrfToken();
    const response = NextResponse.redirect(`${getAppOrigin()}/`, { status: 302 });
    clearOAuthCookie(response);
    setSessionCookies(response, data.token, csrfToken);
    applyNoStoreHeaders(response.headers);
    return response;
  } catch (err) {
    const summary = formatSafeError(err);
    if (stage === "backend_fetch") {
      let host = "invalid_url";
      try {
        host = new URL(getBackendApiUrl()).host;
      } catch {
        // Keep invalid_url fallback
      }
      console.error(`[auth/callback] stage=backend_fetch host=${host} error=${summary}`);
    } else {
      console.error(`[auth/callback] stage=token_exchange error=${summary}`);
    }
    return loginRedirect("auth_failed");
  }
}
