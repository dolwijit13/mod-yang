import crypto from "node:crypto";

let ephemeralOAuthSecret: string | null = null;

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export function getDatabaseUrl(): string {
  const configured = process.env.DATABASE_URL?.trim();
  if (configured) return configured;

  if (process.env.NODE_ENV === "production") {
    throw new Error("Missing required environment variable: DATABASE_URL");
  }

  const host = process.env.PGHOST?.trim() || "127.0.0.1";
  const port = process.env.PGPORT?.trim() || "5432";
  const database =
    process.env.NODE_ENV === "test"
      ? process.env.PGDATABASE_TEST?.trim() || "mod_yang_test"
      : process.env.PGDATABASE?.trim() || "mod_yang_development";
  const user = process.env.PGUSER?.trim();
  const password = process.env.PGPASSWORD?.trim();

  if (user) {
    const auth = password
      ? `${encodeURIComponent(user)}:${encodeURIComponent(password)}@`
      : `${encodeURIComponent(user)}@`;
    return `postgresql://${auth}${host}:${port}/${database}`;
  }

  return `postgresql://${host}:${port}/${database}`;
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

export function getAllowedGoogleEmail(): string {
  return (process.env.ALLOWED_GOOGLE_EMAIL ?? "").trim().toLowerCase();
}

export function getCronSecret(): string {
  return (process.env.CRON_SECRET ?? "").trim();
}

export function getVapidConfig(): {
  publicKey: string | null;
  privateKey: string | null;
  subject: string;
} {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim() || null;
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() || null;
  const subject = process.env.VAPID_SUBJECT?.trim() || "mailto:admin@mod-yang.local";
  return { publicKey, privateKey, subject };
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
