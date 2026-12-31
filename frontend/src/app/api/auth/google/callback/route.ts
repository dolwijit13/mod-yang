import { NextRequest, NextResponse } from "next/server";
import { applyNoStoreHeaders } from "@/lib/backend";
import {
  clearOAuthCookie,
  decodeOAuthStateCookie,
  oauthCookieName,
  setSessionCookies,
} from "@/lib/cookies";
import { constantTimeEqual, generateCsrfToken } from "@/lib/csrf";
import { getAppOrigin } from "@/lib/env";
import { exchangeCodeForIdToken } from "@/lib/oauth";
import { ForbiddenError } from "@/server/errors";
import { enforceRateLimit } from "@/server/http";
import { googleSignIn } from "@/server/services/auth";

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
  const rateLimited = enforceRateLimit(request, "auth_google", 10, 60_000);
  if (rateLimited) return rateLimited;

  const oauthError = request.nextUrl.searchParams.get("error");
  if (oauthError) {
    return loginRedirect("oauth_denied");
  }

  const code = request.nextUrl.searchParams.get("code");
  const returnedState = request.nextUrl.searchParams.get("state");
  const rawOAuthCookie = request.cookies.get(oauthCookieName())?.value;
  const oauthState = decodeOAuthStateCookie(rawOAuthCookie);

  if (
    !oauthState ||
    !code ||
    !returnedState ||
    !constantTimeEqual(returnedState, oauthState.state)
  ) {
    return loginRedirect("invalid_state");
  }

  let stage: "token_exchange" | "google_sign_in" = "token_exchange";

  try {
    const idToken = await exchangeCodeForIdToken({
      code,
      codeVerifier: oauthState.codeVerifier,
    });

    stage = "google_sign_in";
    const result = await googleSignIn({
      idToken,
      expectedNonce: oauthState.nonce,
      userAgent: request.headers.get("user-agent"),
    });

    const csrfToken = generateCsrfToken();
    const response = NextResponse.redirect(`${getAppOrigin()}/`, { status: 302 });
    clearOAuthCookie(response);
    setSessionCookies(response, result.rawToken, csrfToken);
    applyNoStoreHeaders(response.headers);
    return response;
  } catch (err) {
    if (err instanceof ForbiddenError) {
      return loginRedirect("not_allowed");
    }
    const summary = formatSafeError(err);
    console.error(`[auth/callback] stage=${stage} error=${summary}`);
    return loginRedirect("auth_failed");
  }
}
