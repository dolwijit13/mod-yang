import crypto from "node:crypto";
import type { NextRequest } from "next/server";
import { csrfCookieName } from "./cookies";

export function generateCsrfToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export function constantTimeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function validateCsrf(request: NextRequest): boolean {
  const cookieToken = request.cookies.get(csrfCookieName())?.value;
  const headerToken = request.headers.get("x-csrf-token");

  if (!cookieToken || !headerToken) return false;
  return constantTimeEqual(cookieToken, headerToken);
}
