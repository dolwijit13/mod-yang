import crypto from "node:crypto";
import { and, count, eq, gt, isNull, sql } from "drizzle-orm";
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import { constantTimeEqual } from "@/lib/csrf";
import { getAllowedGoogleEmail } from "@/lib/env";
import { getDb, type Db, type DbExecutor } from "../db/client";
import {
  categories,
  sessions,
  users,
  type SessionRow,
  type UserRow,
} from "../db/schema";
import { ForbiddenError, UnauthorizedError } from "../errors";

const GOOGLE_JWKS_URL = new URL("https://www.googleapis.com/oauth2/v3/certs");
const VALID_ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
const ALLOWED_ALGORITHMS = ["RS256"];

export const SESSION_SLIDING_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const SESSION_ABSOLUTE_TTL_MS = 90 * 24 * 60 * 60 * 1000;
export const SESSION_TOUCH_INTERVAL_MS = 60 * 60 * 1000;

const DEFAULT_CATEGORY_NAMES = [
  "ห้องน้ำ",
  "ครัว",
  "ซักล้าง",
  "ของใช้ทั่วไป",
  "ยาและสุขภาพ",
];

let cachedJwks: JWTVerifyGetKey | null = null;

function getGoogleJwks(): JWTVerifyGetKey {
  if (!cachedJwks) {
    cachedJwks = createRemoteJWKSet(GOOGLE_JWKS_URL, {
      cacheMaxAge: 60 * 60 * 1000, // 1 hour
      timeoutDuration: 5000,
    });
  }
  return cachedJwks;
}

export interface VerifiedGoogleIdentity {
  sub: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
}

export async function verifyGoogleIdToken(options: {
  idToken: string;
  expectedNonce: string;
  clientId?: string;
  jwks?: JWTVerifyGetKey;
}): Promise<VerifiedGoogleIdentity> {
  const clientId = (options.clientId ?? process.env.GOOGLE_CLIENT_ID ?? "").trim();
  if (!clientId) {
    throw new UnauthorizedError("OAuth client ID is not configured");
  }
  if (!options.idToken.trim()) {
    throw new UnauthorizedError("Missing ID token");
  }
  if (!options.expectedNonce.trim()) {
    throw new UnauthorizedError("Missing expected nonce");
  }

  let payload: Record<string, unknown>;
  try {
    const verified = await jwtVerify(options.idToken, options.jwks ?? getGoogleJwks(), {
      algorithms: ALLOWED_ALGORITHMS,
      issuer: VALID_ISSUERS,
      audience: clientId,
    });
    payload = verified.payload as Record<string, unknown>;
  } catch {
    throw new UnauthorizedError("Invalid Google ID token");
  }

  if (payload.email_verified !== true) {
    throw new UnauthorizedError("Email not verified");
  }

  const sub = typeof payload.sub === "string" ? payload.sub.trim() : "";
  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  const tokenNonce = typeof payload.nonce === "string" ? payload.nonce : "";

  if (!sub) {
    throw new UnauthorizedError("Missing subject claim");
  }
  if (!email) {
    throw new UnauthorizedError("Missing email claim");
  }
  if (!tokenNonce || !constantTimeEqual(tokenNonce, options.expectedNonce)) {
    throw new UnauthorizedError("Nonce mismatch");
  }

  const name =
    typeof payload.name === "string" && payload.name.trim() ? payload.name.trim() : null;
  const avatarUrl =
    typeof payload.picture === "string" && payload.picture.trim()
      ? payload.picture.trim()
      : null;

  return { sub, email, name, avatarUrl };
}

export function digestSessionToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export async function issueSession(
  db: DbExecutor,
  userId: number,
  options: { userAgent?: string | null; now?: Date } = {}
): Promise<{ session: SessionRow; rawToken: string }> {
  const now = options.now ?? new Date();
  const rawToken = crypto.randomBytes(32).toString("base64url");
  const tokenDigest = digestSessionToken(rawToken);
  const userAgent = (options.userAgent ?? "").slice(0, 500);

  const [session] = await db
    .insert(sessions)
    .values({
      user_id: userId,
      token_digest: tokenDigest,
      expires_at: new Date(now.getTime() + SESSION_SLIDING_TTL_MS),
      absolute_expires_at: new Date(now.getTime() + SESSION_ABSOLUTE_TTL_MS),
      last_used_at: now,
      user_agent: userAgent,
      created_at: now,
      updated_at: now,
    })
    .returning();

  if (!session) {
    throw new Error("Failed to create session");
  }

  return { session, rawToken };
}

export async function authenticateSession(
  rawToken: string,
  options: { db?: Db; now?: Date } = {}
): Promise<{ user: UserRow; session: SessionRow } | null> {
  if (!rawToken || !rawToken.trim()) return null;

  const db = options.db ?? getDb();
  const now = options.now ?? new Date();
  const digest = digestSessionToken(rawToken);

  const rows = await db
    .select({
      session: sessions,
      user: users,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.user_id, users.id))
    .where(
      and(
        eq(sessions.token_digest, digest),
        isNull(sessions.revoked_at),
        gt(sessions.expires_at, now),
        gt(sessions.absolute_expires_at, now)
      )
    )
    .limit(1);

  const found = rows[0];
  if (!found) return null;

  let currentSession = found.session;
  const needsTouch =
    !currentSession.last_used_at ||
    currentSession.last_used_at.getTime() <= now.getTime() - SESSION_TOUCH_INTERVAL_MS;

  if (needsTouch) {
    const slidingExpiry = new Date(now.getTime() + SESSION_SLIDING_TTL_MS);
    const nextExpiry =
      slidingExpiry.getTime() < currentSession.absolute_expires_at.getTime()
        ? slidingExpiry
        : currentSession.absolute_expires_at;

    const [updated] = await db
      .update(sessions)
      .set({
        last_used_at: now,
        expires_at: nextExpiry,
        updated_at: now,
      })
      .where(eq(sessions.id, currentSession.id))
      .returning();

    if (updated) {
      currentSession = updated;
    }
  }

  return { user: found.user, session: currentSession };
}

export async function revokeAllSessionsForUser(
  userId: number,
  options: { db?: Db; now?: Date } = {}
): Promise<void> {
  const db = options.db ?? getDb();
  const now = options.now ?? new Date();
  await db
    .update(sessions)
    .set({ revoked_at: now, updated_at: now })
    .where(and(eq(sessions.user_id, userId), isNull(sessions.revoked_at)));
}

export async function revokeAllSessionsByRawToken(
  rawToken: string,
  options: { db?: Db; now?: Date } = {}
): Promise<void> {
  const auth = await authenticateSession(rawToken, options);
  if (!auth) return;
  await revokeAllSessionsForUser(auth.user.id, options);
}

export async function seedDefaultCategories(
  db: DbExecutor,
  userId: number,
  now = new Date()
): Promise<void> {
  const [existing] = await db
    .select({ value: count() })
    .from(categories)
    .where(eq(categories.user_id, userId));

  if (Number(existing?.value ?? 0) > 0) return;

  await db.insert(categories).values(
    DEFAULT_CATEGORY_NAMES.map((name, idx) => ({
      user_id: userId,
      name,
      sort_order: idx + 1,
      created_at: now,
      updated_at: now,
    }))
  );
}

export async function googleSignIn(options: {
  idToken: string;
  expectedNonce: string;
  userAgent?: string | null;
  db?: Db;
  jwks?: JWTVerifyGetKey;
  now?: Date;
}): Promise<{ user: UserRow; session: SessionRow; rawToken: string }> {
  const identity = await verifyGoogleIdToken({
    idToken: options.idToken,
    expectedNonce: options.expectedNonce,
    jwks: options.jwks,
  });

  const allowedEmail = getAllowedGoogleEmail();
  if (!allowedEmail || !constantTimeEqual(identity.email, allowedEmail)) {
    throw new ForbiddenError("Account is not allowed");
  }

  const db = options.db ?? getDb();
  const now = options.now ?? new Date();

  return db.transaction(async (tx) => {
    const [existingBySub] = await tx
      .select()
      .from(users)
      .where(eq(users.google_sub, identity.sub))
      .limit(1);

    let user: UserRow;

    if (existingBySub) {
      if (!constantTimeEqual(existingBySub.email.toLowerCase(), allowedEmail)) {
        throw new ForbiddenError("Account is not allowed");
      }

      const [updated] = await tx
        .update(users)
        .set({
          name: identity.name,
          avatar_url: identity.avatarUrl,
          updated_at: now,
        })
        .where(eq(users.id, existingBySub.id))
        .returning();
      user = updated ?? existingBySub;
    } else {
      const [conflict] = await tx
        .select({ id: users.id })
        .from(users)
        .where(sql`lower((${users.email})::text) = ${identity.email}`)
        .limit(1);

      if (conflict) {
        throw new ForbiddenError("Account conflict");
      }

      const [created] = await tx
        .insert(users)
        .values({
          email: identity.email,
          google_sub: identity.sub,
          name: identity.name,
          avatar_url: identity.avatarUrl,
          created_at: now,
          updated_at: now,
        })
        .returning();

      if (!created) {
        throw new Error("Failed to create user");
      }

      await seedDefaultCategories(tx, created.id, now);
      user = created;
    }

    const { session, rawToken } = await issueSession(tx, user.id, {
      userAgent: options.userAgent,
      now,
    });

    return { user, session, rawToken };
  });
}
