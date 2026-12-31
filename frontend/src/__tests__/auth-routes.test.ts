import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { encodeOAuthStateCookie } from "@/lib/cookies";
import { ForbiddenError } from "@/server/errors";

const googleSignInMock = vi.fn();
const authenticateSessionMock = vi.fn();
const revokeAllSessionsByRawTokenMock = vi.fn();
const syncDueCustomRemindersMock = vi.fn();
const getPendingChecklistCountMock = vi.fn();

vi.mock("@/server/services/auth", () => ({
  googleSignIn: (...args: unknown[]) => googleSignInMock(...args),
  authenticateSession: (...args: unknown[]) => authenticateSessionMock(...args),
  revokeAllSessionsByRawToken: (...args: unknown[]) => revokeAllSessionsByRawTokenMock(...args),
}));

vi.mock("@/server/services/alerts-sync", () => ({
  syncDueCustomReminders: (...args: unknown[]) => syncDueCustomRemindersMock(...args),
  getPendingChecklistCount: (...args: unknown[]) => getPendingChecklistCountMock(...args),
}));

import { GET as googleCallbackGET } from "@/app/api/auth/google/callback/route";
import { GET as googleStartGET } from "@/app/api/auth/google/route";
import { POST as logoutPOST } from "@/app/api/auth/logout/route";
import { GET as meGET } from "@/app/api/auth/me/route";

describe("Auth Route Handlers (Direct Server Services)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    googleSignInMock.mockReset();
    authenticateSessionMock.mockReset();
    revokeAllSessionsByRawTokenMock.mockReset();
    syncDueCustomRemindersMock.mockReset();
    getPendingChecklistCountMock.mockReset();

    vi.stubEnv("APP_ORIGIN", "https://mod-yang.example.com");
    vi.stubEnv("GOOGLE_CLIENT_ID", "test-client-id.apps.googleusercontent.com");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "test-client-secret");
    vi.stubEnv("OAUTH_STATE_SECRET", "test-oauth-secret-32-bytes-minimum");
    vi.stubEnv("NODE_ENV", "production");
  });

  it("GET /api/auth/google redirects to Google with PKCE S256 and sets hardened __Host- OAuth cookie", async () => {
    const response = await googleStartGET();
    expect(response.status).toBe(302);

    const location = response.headers.get("location");
    expect(location).toBeTruthy();
    const authUrl = new URL(location!);
    expect(authUrl.origin).toBe("https://accounts.google.com");
    expect(authUrl.searchParams.get("scope")).toBe("openid email profile");
    expect(authUrl.searchParams.get("code_challenge_method")).toBe("S256");
    expect(authUrl.searchParams.get("code_challenge")).toBeTruthy();
    expect(authUrl.searchParams.get("state")).toBeTruthy();
    expect(authUrl.searchParams.get("nonce")).toBeTruthy();

    const setCookie = response.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain("__Host-mod_yang_oauth=");
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("Secure");
    expect(setCookie.toLowerCase()).toContain("samesite=lax");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("SEC_03: valid callback sets __Host-mod_yang_session (HttpOnly, Secure, SameSite=Lax) and CSRF cookie", async () => {
    const oauthCookie = encodeOAuthStateCookie({
      state: "valid-state",
      nonce: "valid-nonce",
      codeVerifier: "valid-verifier",
      exp: Date.now() + 60_000,
    });

    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ id_token: "mock-id-token" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    googleSignInMock.mockResolvedValueOnce({
      rawToken: "opaque-session-token",
      session: { expires_at: new Date() },
      user: { id: 1, email: "owner@example.com" },
    });

    const req = new NextRequest(
      "https://mod-yang.example.com/api/auth/google/callback?code=auth-code&state=valid-state",
      {
        headers: {
          cookie: `__Host-mod_yang_oauth=${oauthCookie}`,
        },
      }
    );

    const res = await googleCallbackGET(req);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://mod-yang.example.com/");
    expect(res.headers.get("cache-control")).toBe("no-store");

    const setCookies = res.headers.getSetCookie().join("\n");
    expect(setCookies).toContain("__Host-mod_yang_session=opaque-session-token");
    expect(setCookies).toContain("__Host-mod_yang_csrf=");
    expect(setCookies).toContain("HttpOnly");
    expect(setCookies).toContain("Secure");
    expect(setCookies.toLowerCase()).toContain("samesite=lax");
    expect(setCookies.toLowerCase()).not.toContain("domain=");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(googleSignInMock).toHaveBeenCalledWith(
      expect.objectContaining({
        idToken: "mock-id-token",
        expectedNonce: "valid-nonce",
      })
    );
  });

  it("SEC_10: callback rejects mismatched state without calling Google or googleSignIn", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");
    const oauthCookie = encodeOAuthStateCookie({
      state: "expected-state",
      nonce: "nonce",
      codeVerifier: "verifier",
      exp: Date.now() + 60_000,
    });

    const req = new NextRequest(
      "https://mod-yang.example.com/api/auth/google/callback?code=auth-code&state=wrong-state",
      { headers: { cookie: `__Host-mod_yang_oauth=${oauthCookie}` } }
    );

    const res = await googleCallbackGET(req);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(
      "https://mod-yang.example.com/login?error=invalid_state"
    );
    expect(fetchMock).not.toHaveBeenCalled();
    expect(googleSignInMock).not.toHaveBeenCalled();
  });

  it("SEC_09: callback redirects to not_allowed when googleSignIn rejects non-whitelisted email with ForbiddenError", async () => {
    const oauthCookie = encodeOAuthStateCookie({
      state: "ok-state",
      nonce: "ok-nonce",
      codeVerifier: "ok-verifier",
      exp: Date.now() + 60_000,
    });

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ id_token: "mock-id-token" }), { status: 200 })
    );
    googleSignInMock.mockRejectedValueOnce(new ForbiddenError("Account is not allowed"));

    const req = new NextRequest(
      "https://mod-yang.example.com/api/auth/google/callback?code=auth-code&state=ok-state",
      { headers: { cookie: `__Host-mod_yang_oauth=${oauthCookie}` } }
    );

    const res = await googleCallbackGET(req);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(
      "https://mod-yang.example.com/login?error=not_allowed"
    );
    expect(res.headers.getSetCookie().join("\n")).not.toContain("__Host-mod_yang_session=opaque");
  });

  it("logs safe token_exchange error code without secrets when Google rejects token exchange", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const oauthCookie = encodeOAuthStateCookie({
      state: "ok-state",
      nonce: "ok-nonce",
      codeVerifier: "ok-verifier",
      exp: Date.now() + 60_000,
    });

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: "invalid_client",
          error_description: "Secret details must not be logged",
        }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      )
    );

    const req = new NextRequest(
      "https://mod-yang.example.com/api/auth/google/callback?code=auth-code&state=ok-state",
      { headers: { cookie: `__Host-mod_yang_oauth=${oauthCookie}` } }
    );

    const res = await googleCallbackGET(req);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(
      "https://mod-yang.example.com/login?error=auth_failed"
    );

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const logged = String(errorSpy.mock.calls[0]?.[0] ?? "");
    expect(logged).toContain("[auth/callback] stage=token_exchange");
    expect(logged).toContain("invalid_client");
    expect(logged).not.toContain("test-client-secret");
    expect(logged).not.toContain("auth-code");
    expect(logged).not.toContain("Secret details must not be logged");
    errorSpy.mockRestore();
  });

  it("SEC_01: GET /api/auth/me returns 401 with no-store when unauthenticated", async () => {
    const req = new NextRequest("https://mod-yang.example.com/api/auth/me");
    const res = await meGET(req);
    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("SEC_04: POST /api/auth/logout rejects missing/invalid CSRF with 403 and succeeds with valid CSRF", async () => {
    const noCsrfReq = new NextRequest("https://mod-yang.example.com/api/auth/logout", {
      method: "POST",
      headers: { cookie: "__Host-mod_yang_session=tok; __Host-mod_yang_csrf=csrf123" },
    });
    const forbidden = await logoutPOST(noCsrfReq);
    expect(forbidden.status).toBe(403);

    revokeAllSessionsByRawTokenMock.mockResolvedValueOnce(undefined);

    const validReq = new NextRequest("https://mod-yang.example.com/api/auth/logout", {
      method: "POST",
      headers: {
        cookie: "__Host-mod_yang_session=tok; __Host-mod_yang_csrf=csrf123",
        "x-csrf-token": "csrf123",
      },
    });
    const ok = await logoutPOST(validReq);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe("no-store");
    expect(ok.headers.getSetCookie().join("\n")).toContain("Max-Age=0");
    expect(revokeAllSessionsByRawTokenMock).toHaveBeenCalledWith("tok");
  });
});
