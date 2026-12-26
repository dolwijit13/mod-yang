import { NextResponse } from "next/server";
import { applyNoStoreHeaders } from "@/lib/backend";
import { OAUTH_COOKIE_MAX_AGE_SECONDS, setOAuthCookie } from "@/lib/cookies";
import { getAppOrigin } from "@/lib/env";
import {
  buildGoogleAuthUrl,
  generateCodeChallenge,
  generateCodeVerifier,
  generateRandomToken,
} from "@/lib/oauth";

export async function GET() {
  try {
    const state = generateRandomToken(24);
    const nonce = generateRandomToken(24);
    const codeVerifier = generateCodeVerifier();
    const codeChallenge = generateCodeChallenge(codeVerifier);

    const authUrl = buildGoogleAuthUrl({ state, nonce, codeChallenge });
    const response = NextResponse.redirect(authUrl, { status: 302 });

    setOAuthCookie(response, {
      state,
      nonce,
      codeVerifier,
      exp: Date.now() + OAUTH_COOKIE_MAX_AGE_SECONDS * 1000,
    });
    applyNoStoreHeaders(response.headers);
    return response;
  } catch (err) {
    console.error(`[auth/start] error=${err instanceof Error ? err.message : "unknown_error"}`);
    const fallback = NextResponse.redirect(`${getAppOrigin()}/login?error=auth_failed`, {
      status: 302,
    });
    applyNoStoreHeaders(fallback.headers);
    return fallback;
  }
}
