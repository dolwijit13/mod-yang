import crypto from "node:crypto";
import { getAppOrigin, getGoogleClientId, getGoogleClientSecret } from "./env";

const GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";

export function generateRandomToken(byteLength = 32): string {
  return crypto.randomBytes(byteLength).toString("base64url");
}

export function generateCodeVerifier(): string {
  return generateRandomToken(32);
}

export function generateCodeChallenge(codeVerifier: string): string {
  return crypto.createHash("sha256").update(codeVerifier).digest("base64url");
}

export function getGoogleRedirectUri(): string {
  return `${getAppOrigin()}/api/auth/google/callback`;
}

export function buildGoogleAuthUrl(params: {
  state: string;
  nonce: string;
  codeChallenge: string;
}): string {
  const url = new URL(GOOGLE_AUTH_ENDPOINT);
  url.searchParams.set("client_id", getGoogleClientId());
  url.searchParams.set("redirect_uri", getGoogleRedirectUri());
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", params.state);
  url.searchParams.set("nonce", params.nonce);
  url.searchParams.set("code_challenge", params.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("prompt", "select_account");
  return url.toString();
}

export async function exchangeCodeForIdToken(params: {
  code: string;
  codeVerifier: string;
}): Promise<string> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code: params.code,
    code_verifier: params.codeVerifier,
    redirect_uri: getGoogleRedirectUri(),
    client_id: getGoogleClientId(),
    client_secret: getGoogleClientSecret(),
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);

  try {
    const response = await fetch(GOOGLE_TOKEN_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      cache: "no-store",
      signal: controller.signal,
    });

    if (!response.ok) {
      let oauthError: string | null = null;
      try {
        const errBody = (await response.json()) as { error?: unknown };
        if (typeof errBody.error === "string" && /^[a-z0-9_.-]{1,64}$/i.test(errBody.error)) {
          oauthError = errBody.error;
        }
      } catch {
        // Ignore non-JSON error responses; never log raw body
      }
      throw new Error(
        oauthError
          ? `Google token exchange failed (${response.status}: ${oauthError})`
          : `Google token exchange failed (${response.status})`
      );
    }

    const data = (await response.json()) as { id_token?: unknown };
    if (typeof data.id_token !== "string" || !data.id_token) {
      throw new Error("Google token response missing id_token");
    }

    return data.id_token;
  } finally {
    clearTimeout(timer);
  }
}
