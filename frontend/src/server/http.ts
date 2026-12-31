import { NextRequest, NextResponse } from "next/server";
import { applyNoStoreHeaders } from "@/lib/backend";
import { clearSessionCookies, sessionCookieName } from "@/lib/cookies";
import { constantTimeEqual, validateCsrf } from "@/lib/csrf";
import { getCronSecret } from "@/lib/env";
import type { SessionRow, UserRow } from "./db/schema";
import {
  AppError,
  BadRequestError,
  NotFoundError,
  isPgCheckViolation,
  isPgUniqueViolation,
} from "./errors";
import { checkRateLimit } from "./rate-limit";

const MUTATING_METHODS = new Set(["POST", "PATCH", "PUT", "DELETE"]);
const POSITIVE_INT_RE = /^\d+$/;

export function jsonOk(body: unknown, status = 200): NextResponse {
  const res = NextResponse.json(body, { status });
  applyNoStoreHeaders(res.headers);
  return res;
}

export function jsonError(status: number, code: string, message: string): NextResponse {
  const res = NextResponse.json({ error: { code, message } }, { status });
  applyNoStoreHeaders(res.headers);
  return res;
}

export function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "127.0.0.1";
}

export function enforceRateLimit(
  request: NextRequest,
  bucket: string,
  limit: number,
  windowMs = 60_000
): NextResponse | null {
  if (process.env.NODE_ENV === "test" && process.env.ENABLE_RATE_LIMIT_IN_TEST !== "1") {
    return null;
  }
  const ip = getClientIp(request);
  const result = checkRateLimit(`${bucket}:${ip}`, limit, windowMs);
  if (!result.allowed) {
    const res = jsonError(429, "rate_limited", "Too many requests");
    res.headers.set("Retry-After", String(result.retryAfterSeconds));
    return res;
  }
  return null;
}

export function parsePositiveIntId(raw: string | undefined | null): number {
  const trimmed = (raw ?? "").trim();
  if (!POSITIVE_INT_RE.test(trimmed)) {
    throw new NotFoundError();
  }
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new NotFoundError();
  }
  return value;
}

export function parseBooleanParam(raw: unknown): boolean {
  if (typeof raw === "boolean") return raw;
  if (typeof raw === "number") return raw === 1;
  if (typeof raw === "string") {
    const normalized = raw.trim().toLowerCase();
    return normalized === "true" || normalized === "1" || normalized === "t" || normalized === "yes";
  }
  return false;
}

export function sanitizeSqlLike(input: string): string {
  return input.replace(/[\\%_]/g, "\\$&");
}

export async function parseJsonBody(request: NextRequest): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (!text.trim()) return {};
  try {
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new BadRequestError("Request body must be a JSON object");
    }
    return parsed as Record<string, unknown>;
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new BadRequestError("Invalid JSON body");
  }
}

export function requireNestedObject(
  body: Record<string, unknown>,
  key: string
): Record<string, unknown> {
  const value = body[key];
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new BadRequestError(`Missing required parameter: ${key}`);
  }
  return value as Record<string, unknown>;
}

export function handleRouteError(err: unknown): NextResponse {
  if (err instanceof AppError) {
    return jsonError(err.status, err.code, err.message);
  }
  if (isPgUniqueViolation(err)) {
    return jsonError(422, "validation_error", "ข้อมูลซ้ำกับที่มีอยู่แล้ว");
  }
  if (isPgCheckViolation(err)) {
    return jsonError(422, "validation_error", "ข้อมูลไม่ถูกต้องตามเงื่อนไข");
  }
  const errName = err instanceof Error ? err.name : "UnknownError";
  console.error(`[api] unhandled_error=${errName}`);
  return jsonError(500, "internal_error", "Internal server error");
}

export interface AuthContext {
  user: UserRow;
  session: SessionRow;
  request: NextRequest;
}

export type SessionAuthenticator = (
  rawToken: string
) => Promise<{ user: UserRow; session: SessionRow } | null>;

export async function withAuthenticatedRequest(
  request: NextRequest,
  authenticate: SessionAuthenticator,
  handler: (ctx: AuthContext) => Promise<NextResponse>,
  options: { rateLimitBucket?: string; rateLimitMax?: number } = {}
): Promise<NextResponse> {
  const generalLimited = enforceRateLimit(request, "api", 120, 60_000);
  if (generalLimited) return generalLimited;

  if (options.rateLimitBucket && options.rateLimitMax) {
    const specificLimited = enforceRateLimit(
      request,
      options.rateLimitBucket,
      options.rateLimitMax,
      60_000
    );
    if (specificLimited) return specificLimited;
  }

  const token = request.cookies.get(sessionCookieName())?.value;
  if (!token) {
    return jsonError(401, "unauthorized", "Authentication required");
  }

  const method = request.method.toUpperCase();
  if (MUTATING_METHODS.has(method) && !validateCsrf(request)) {
    return jsonError(403, "csrf_invalid", "Invalid CSRF token");
  }

  try {
    const auth = await authenticate(token);
    if (!auth) {
      const res = jsonError(401, "unauthorized", "Authentication required");
      clearSessionCookies(res);
      return res;
    }

    return await handler({
      user: auth.user,
      session: auth.session,
      request,
    });
  } catch (err) {
    return handleRouteError(err);
  }
}

export function verifyCronSecretHeader(request: NextRequest): boolean {
  const expected = getCronSecret();
  const provided = request.headers.get("x-cron-secret") ?? "";
  if (!expected || !provided) return false;
  return constantTimeEqual(provided, expected);
}
