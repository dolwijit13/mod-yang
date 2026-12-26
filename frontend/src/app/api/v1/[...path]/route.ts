import { NextRequest, NextResponse } from "next/server";
import { applyNoStoreHeaders, backendFetch } from "@/lib/backend";
import { clearSessionCookies, sessionCookieName } from "@/lib/cookies";
import { validateCsrf } from "@/lib/csrf";

export const maxDuration = 60;

const MUTATING_METHODS = new Set(["POST", "PATCH", "DELETE"]);

function jsonError(status: number, code: string, message: string): NextResponse {
  const res = NextResponse.json({ error: { code, message } }, { status });
  applyNoStoreHeaders(res.headers);
  return res;
}

async function handleProxy(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<NextResponse> {
  const { path } = await context.params;
  if (!path || path.length === 0) {
    return jsonError(404, "not_found", "Endpoint not found");
  }

  // Block internal cron endpoints and path traversal segments
  if (path[0] === "internal" || path.some((segment) => segment === ".." || segment === ".")) {
    return jsonError(403, "forbidden", "Access denied");
  }

  const token = request.cookies.get(sessionCookieName())?.value;
  if (!token) {
    return jsonError(401, "unauthorized", "Authentication required");
  }

  const method = request.method.toUpperCase();
  if (MUTATING_METHODS.has(method) && !validateCsrf(request)) {
    return jsonError(403, "csrf_invalid", "Invalid CSRF token");
  }

  const search = request.nextUrl.search;
  const safePath = path.map((segment) => encodeURIComponent(segment)).join("/");
  const targetPath = `/api/v1/${safePath}${search}`;

  const body = MUTATING_METHODS.has(method) ? await request.text() : null;
  const contentType = MUTATING_METHODS.has(method)
    ? request.headers.get("content-type") ?? "application/json"
    : null;

  try {
    // Intentionally never forwards client Authorization or X-Cron-Secret headers
    const backendRes = await backendFetch(targetPath, {
      method,
      token,
      body,
      contentType,
      userAgent: request.headers.get("user-agent"),
    });

    const responseText = await backendRes.text();
    const response = new NextResponse(responseText, {
      status: backendRes.status,
      headers: {
        "Content-Type": backendRes.headers.get("content-type") ?? "application/json",
      },
    });

    if (backendRes.status === 401) {
      clearSessionCookies(response);
    }

    applyNoStoreHeaders(response.headers);
    return response;
  } catch {
    return jsonError(502, "backend_unavailable", "Service temporarily unavailable");
  }
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return handleProxy(request, context);
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return handleProxy(request, context);
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return handleProxy(request, context);
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return handleProxy(request, context);
}
