import crypto from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  decodeOAuthStateCookie,
  encodeOAuthStateCookie,
  type OAuthStatePayload,
} from "@/lib/cookies";
import { generateCodeChallenge, generateCodeVerifier } from "@/lib/oauth";

describe("oauth & signed state cookie helpers", () => {
  beforeEach(() => {
    vi.stubEnv("OAUTH_STATE_SECRET", "test-secret-key-for-vitest-only");
  });

  it("computes RFC 7636 S256 PKCE code challenge accurately", () => {
    const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
    const expected = crypto.createHash("sha256").update(verifier).digest("base64url");
    expect(generateCodeChallenge(verifier)).toBe(expected);
    expect(generateCodeChallenge(generateCodeVerifier()).length).toBe(43);
  });

  it("round-trips a valid signed OAuth state cookie", () => {
    const payload: OAuthStatePayload = {
      state: "state-123",
      nonce: "nonce-456",
      codeVerifier: "verifier-789",
      exp: Date.now() + 60_000,
    };

    const encoded = encodeOAuthStateCookie(payload);
    expect(decodeOAuthStateCookie(encoded)).toEqual(payload);
  });

  it("rejects tampered or expired OAuth state cookies", () => {
    const payload: OAuthStatePayload = {
      state: "state-123",
      nonce: "nonce-456",
      codeVerifier: "verifier-789",
      exp: Date.now() + 60_000,
    };

    const encoded = encodeOAuthStateCookie(payload);
    const tampered = `x${encoded.slice(1)}`;
    expect(decodeOAuthStateCookie(tampered)).toBeNull();

    const expired = encodeOAuthStateCookie({ ...payload, exp: Date.now() - 1_000 });
    expect(decodeOAuthStateCookie(expired)).toBeNull();
    expect(decodeOAuthStateCookie(undefined)).toBeNull();
    expect(decodeOAuthStateCookie("invalid")).toBeNull();
  });
});
