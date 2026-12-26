import crypto from "node:crypto";
import type { NextResponse } from "next/server";
import { getOAuthStateSecret, isProdCookies } from "./env";

export const OAUTH_COOKIE_MAX_AGE_SECONDS = 300; // 5 minutes
export const SESSION_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

export interface OAuthStatePayload {
  state: string;
  nonce: string;
  codeVerifier: string;
  exp: number;
}

export function sessionCookieName(): string {
  return isProdCookies() ? "__Host-mod_yang_session" : "mod_yang_session";
}

export function csrfCookieName(): string {
  return isProdCookies() ? "__Host-mod_yang_csrf" : "mod_yang_csrf";
}

export function oauthCookieName(): string {
  return isProdCookies() ? "__Host-mod_yang_oauth" : "mod_yang_oauth";
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input).toString("base64url");
}

function signPayload(encodedPayload: string): string {
  return crypto
    .createHmac("sha256", getOAuthStateSecret())
    .update(encodedPayload)
    .digest("base64url");
}

export function encodeOAuthStateCookie(payload: OAuthStatePayload): string {
  const encoded = base64UrlEncode(JSON.stringify(payload));
  const signature = signPayload(encoded);
  return `${encoded}.${signature}`;
}

export function decodeOAuthStateCookie(rawValue: string | undefined): OAuthStatePayload | null {
  if (!rawValue) return null;

  const parts = rawValue.split(".");
  if (parts.length !== 2) return null;

  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = signPayload(encoded);
  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (providedBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Partial<OAuthStatePayload>;
    if (
      typeof parsed.state !== "string" ||
      typeof parsed.nonce !== "string" ||
      typeof parsed.codeVerifier !== "string" ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }
    if (Date.now() > parsed.exp) return null;

    return {
      state: parsed.state,
      nonce: parsed.nonce,
      codeVerifier: parsed.codeVerifier,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function setOAuthCookie(response: NextResponse, payload: OAuthStatePayload): void {
  response.cookies.set(oauthCookieName(), encodeOAuthStateCookie(payload), {
    httpOnly: true,
    secure: isProdCookies(),
    sameSite: "lax",
    path: "/",
    maxAge: OAUTH_COOKIE_MAX_AGE_SECONDS,
  });
}

export function clearOAuthCookie(response: NextResponse): void {
  response.cookies.set(oauthCookieName(), "", {
    httpOnly: true,
    secure: isProdCookies(),
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export function setSessionCookies(
  response: NextResponse,
  sessionToken: string,
  csrfToken: string
): void {
  response.cookies.set(sessionCookieName(), sessionToken, {
    httpOnly: true,
    secure: isProdCookies(),
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_COOKIE_MAX_AGE_SECONDS,
  });

  response.cookies.set(csrfCookieName(), csrfToken, {
    httpOnly: false,
    secure: isProdCookies(),
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_COOKIE_MAX_AGE_SECONDS,
  });
}

export function setCsrfCookie(response: NextResponse, csrfToken: string): void {
  response.cookies.set(csrfCookieName(), csrfToken, {
    httpOnly: false,
    secure: isProdCookies(),
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_COOKIE_MAX_AGE_SECONDS,
  });
}

export function clearSessionCookies(response: NextResponse): void {
  response.cookies.set(sessionCookieName(), "", {
    httpOnly: true,
    secure: isProdCookies(),
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });

  response.cookies.set(csrfCookieName(), "", {
    httpOnly: false,
    secure: isProdCookies(),
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}
