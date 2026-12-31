import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { beforeAll, describe, expect, it } from "vitest";
import { verifyGoogleIdToken } from "@/server/services/auth";

describe("Google OIDC ID Token Verifier (jose RS256)", () => {
  let privateKey: CryptoKey;
  let jwks: ReturnType<typeof createLocalJWKSet>;
  const clientId = "test-google-client-id.apps.googleusercontent.com";

  beforeAll(async () => {
    const pair = await generateKeyPair("RS256");
    privateKey = pair.privateKey;
    const publicJwk = await exportJWK(pair.publicKey);
    publicJwk.kid = "test-kid-1";
    publicJwk.alg = "RS256";
    publicJwk.use = "sig";
    jwks = createLocalJWKSet({ keys: [publicJwk] });
  });

  async function signToken(claims: Record<string, unknown>, expOffsetSec = 300) {
    const now = Math.floor(Date.now() / 1000);
    return new SignJWT({
      sub: "google-sub-123",
      email: "Owner@Example.com",
      email_verified: true,
      name: "Owner Name",
      picture: "https://lh3.googleusercontent.com/avatar.png",
      nonce: "expected-nonce",
      ...claims,
    })
      .setProtectedHeader({ alg: "RS256", kid: "test-kid-1" })
      .setIssuer("https://accounts.google.com")
      .setAudience(clientId)
      .setIssuedAt(now)
      .setExpirationTime(now + expOffsetSec)
      .sign(privateKey);
  }

  it("verifies a valid RS256 Google ID token and normalizes email", async () => {
    const token = await signToken({});
    const identity = await verifyGoogleIdToken({
      idToken: token,
      expectedNonce: "expected-nonce",
      clientId,
      jwks,
    });

    expect(identity).toEqual({
      sub: "google-sub-123",
      email: "owner@example.com",
      name: "Owner Name",
      avatarUrl: "https://lh3.googleusercontent.com/avatar.png",
    });
  });

  it("rejects nonce mismatch", async () => {
    const token = await signToken({ nonce: "wrong-nonce" });
    await expect(
      verifyGoogleIdToken({
        idToken: token,
        expectedNonce: "expected-nonce",
        clientId,
        jwks,
      })
    ).rejects.toThrow("Nonce mismatch");
  });

  it("rejects unverified email", async () => {
    const token = await signToken({ email_verified: false });
    await expect(
      verifyGoogleIdToken({
        idToken: token,
        expectedNonce: "expected-nonce",
        clientId,
        jwks,
      })
    ).rejects.toThrow("Email not verified");
  });

  it("rejects expired tokens", async () => {
    const token = await signToken({}, -60);
    await expect(
      verifyGoogleIdToken({
        idToken: token,
        expectedNonce: "expected-nonce",
        clientId,
        jwks,
      })
    ).rejects.toThrow("Invalid Google ID token");
  });

  it("rejects HS256 / non-RS256 tokens", async () => {
    const hsToken = await new SignJWT({
      sub: "google-sub-123",
      email: "owner@example.com",
      email_verified: true,
      nonce: "expected-nonce",
    })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuer("https://accounts.google.com")
      .setAudience(clientId)
      .setExpirationTime("5m")
      .sign(new TextEncoder().encode("symmetric-secret"));

    await expect(
      verifyGoogleIdToken({
        idToken: hsToken,
        expectedNonce: "expected-nonce",
        clientId,
        jwks,
      })
    ).rejects.toThrow("Invalid Google ID token");
  });
});
