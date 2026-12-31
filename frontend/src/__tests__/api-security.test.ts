import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const authenticateSessionMock = vi.fn();
const dispatchDailyMock = vi.fn();

vi.mock("@/server/services/auth", () => ({
  authenticateSession: (...args: unknown[]) => authenticateSessionMock(...args),
}));

vi.mock("@/server/services/notifications", () => ({
  dispatchDailyNotifications: (...args: unknown[]) => dispatchDailyMock(...args),
}));

import { GET as healthGET } from "@/app/api/v1/health/route";
import { POST as dispatchPOST } from "@/app/api/v1/internal/notifications/dispatch/route";
import { GET as itemsGET, POST as itemsPOST } from "@/app/api/v1/items/route";

describe("API v1 Route Security Guards", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    authenticateSessionMock.mockReset();
    dispatchDailyMock.mockReset();
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("CRON_SECRET", "super-secret-cron-token-32-bytes");
  });

  it("GET /api/v1/health returns 200 with security headers", async () => {
    const res = await healthGET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
  });

  it("GET /api/v1/items returns 401 when unauthenticated", async () => {
    const req = new NextRequest("https://mod-yang.example.com/api/v1/items");
    const res = await itemsGET(req);
    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("POST /api/v1/items enforces CSRF double-submit before hitting DB", async () => {
    const req = new NextRequest("https://mod-yang.example.com/api/v1/items", {
      method: "POST",
      headers: {
        cookie: "__Host-mod_yang_session=tok; __Host-mod_yang_csrf=c1",
        "content-type": "application/json",
      },
      body: JSON.stringify({ item: { name: "Soap" } }),
    });
    const res = await itemsPOST(req);
    expect(res.status).toBe(403);
    expect(authenticateSessionMock).not.toHaveBeenCalled();
  });

  it("POST /api/v1/internal/notifications/dispatch rejects missing or wrong X-Cron-Secret with 401", async () => {
    const missingReq = new NextRequest(
      "https://mod-yang.example.com/api/v1/internal/notifications/dispatch",
      { method: "POST" }
    );
    const missingRes = await dispatchPOST(missingReq);
    expect(missingRes.status).toBe(401);

    const wrongReq = new NextRequest(
      "https://mod-yang.example.com/api/v1/internal/notifications/dispatch",
      {
        method: "POST",
        headers: { "x-cron-secret": "wrong-secret" },
      }
    );
    const wrongRes = await dispatchPOST(wrongReq);
    expect(wrongRes.status).toBe(401);
    expect(dispatchDailyMock).not.toHaveBeenCalled();
  });

  it("POST /api/v1/internal/notifications/dispatch succeeds with valid X-Cron-Secret", async () => {
    dispatchDailyMock.mockResolvedValueOnce({
      users_processed: 1,
      sent: 1,
      skipped: 0,
      failed: 0,
      expired_removed: 0,
    });

    const req = new NextRequest(
      "https://mod-yang.example.com/api/v1/internal/notifications/dispatch?force=true",
      {
        method: "POST",
        headers: { "x-cron-secret": "super-secret-cron-token-32-bytes" },
      }
    );
    const res = await dispatchPOST(req);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      users_processed: 1,
      sent: 1,
      skipped: 0,
      failed: 0,
      expired_removed: 0,
    });
    expect(dispatchDailyMock).toHaveBeenCalledWith({ force: true });
  });
});
