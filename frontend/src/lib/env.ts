import crypto from "node:crypto";

let ephemeralOAuthSecret: string | null = null;

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export function getBackendApiUrl(): string {
  if (process.env.NODE_ENV === "production") {
    return requireEnv("BACKEND_API_URL").replace(/\/+$/, "");
  }
  return (process.env.BACKEND_API_URL?.trim() || "http://127.0.0.1:3001").replace(/\/+$/, "");
}

export function getAppOrigin(): string {
  if (process.env.NODE_ENV === "production") {
    return requireEnv("APP_ORIGIN").replace(/\/+$/, "");
  }
  return (process.env.APP_ORIGIN?.trim() || "http://localhost:3000").replace(/\/+$/, "");
}

export function getGoogleClientId(): string {
  return requireEnv("GOOGLE_CLIENT_ID");
}

export function getGoogleClientSecret(): string {
  return requireEnv("GOOGLE_CLIENT_SECRET");
}

export function getOAuthStateSecret(): string {
  const configured = process.env.OAUTH_STATE_SECRET?.trim();
  if (configured) return configured;

  if (process.env.NODE_ENV === "production") {
    throw new Error("Missing required environment variable: OAUTH_STATE_SECRET");
  }

  if (!ephemeralOAuthSecret) {
    console.warn("Generating ephemeral OAUTH_STATE_SECRET. Instance-isolated!");
    ephemeralOAuthSecret = crypto.randomBytes(32).toString("hex");
  }
  return ephemeralOAuthSecret;
}

export function isProdCookies(): boolean {
  return process.env.NODE_ENV === "production";
}
