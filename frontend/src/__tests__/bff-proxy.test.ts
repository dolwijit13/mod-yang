import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as proxyGET, POST as proxyPOST } from "@/app/api/v1/[...path]/route";

describe("BFF proxy /api/v1/[...path]", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("BACKEND_API_URL", "http://127.0.0.1:3001");
  });

  it("returns 401 when unauthenticated", async () => {
    const req = new NextRequest("https://mod-yang.example.com/api/v1/items");
    const res = await proxyGET(req, { params: Promise.resolve({ path: ["items"] }) });
    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("blocks internal/* endpoints and traversal segments with 403", async () => {
    const req = new NextRequest(
      "https://mod-yang.example.com/api/v1/internal/notifications/dispatch",
      {
        method: "POST",
        headers: {
          cookie: "__Host-mod_yang_session=tok; __Host-mod_yang_csrf=c1",
          "x-csrf-token": "c1",
        },
      }
    );
    const res = await proxyPOST(req, {
      params: Promise.resolve({ path: ["internal", "notifications", "dispatch"] }),
    });
    expect(res.status).toBe(403);

    const traversalReq = new NextRequest("https://mod-yang.example.com/api/v1/items/../internal", {
      headers: { cookie: "__Host-mod_yang_session=tok" },
    });
    const traversalRes = await proxyGET(traversalReq, {
      params: Promise.resolve({ path: ["items", "..", "internal"] }),
    });
    expect(traversalRes.status).toBe(403);
  });

  it("enforces CSRF on POST requests", async () => {
    const req = new NextRequest("https://mod-yang.example.com/api/v1/items", {
      method: "POST",
      headers: { cookie: "__Host-mod_yang_session=tok; __Host-mod_yang_csrf=c1" },
    });
    const res = await proxyPOST(req, { params: Promise.resolve({ path: ["items"] }) });
    expect(res.status).toBe(403);
  });

  it("strips spoofed Authorization and X-Cron-Secret headers and injects session Bearer token", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));

    const req = new NextRequest("https://mod-yang.example.com/api/v1/items?low_stock=true", {
      method: "POST",
      headers: {
        cookie: "__Host-mod_yang_session=real-session; __Host-mod_yang_csrf=c1",
        "x-csrf-token": "c1",
        authorization: "Bearer spoofed",
        "x-cron-secret": "spoofed-cron",
        "content-type": "application/json",
      },
      body: JSON.stringify({ name: "Soap" }),
    });

    const res = await proxyPOST(req, { params: Promise.resolve({ path: ["items"] }) });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchMock.mock.calls[0];
    expect(calledUrl).toBe("http://127.0.0.1:3001/api/v1/items?low_stock=true");
    const headers = calledInit?.headers as Headers;
    expect(headers.get("authorization")).toBe("Bearer real-session");
    expect(headers.get("x-cron-secret")).toBeNull();
  });
});
