import { getBackendApiUrl } from "./env";

export interface UserProfile {
  id: number;
  email: string;
  name: string | null;
  avatar_url: string | null;
  timezone: string;
  daily_notify_time: string;
  notify_on_zero: boolean;
}

export async function backendFetch(
  path: string,
  options: {
    method?: string;
    token?: string;
    body?: string | null;
    contentType?: string | null;
    userAgent?: string | null;
    timeoutMs?: number;
  } = {}
): Promise<Response> {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = `${getBackendApiUrl()}${normalizedPath}`;

  const headers = new Headers();
  if (options.token) {
    headers.set("Authorization", `Bearer ${options.token}`);
  }
  if (options.contentType) {
    headers.set("Content-Type", options.contentType);
  }
  if (options.userAgent) {
    headers.set("User-Agent", options.userAgent);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 15_000);

  try {
    return await fetch(url, {
      method: options.method ?? "GET",
      headers,
      body: options.body ?? undefined,
      cache: "no-store",
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export function applyNoStoreHeaders(headers: Headers): void {
  headers.set("Cache-Control", "no-store");
  headers.set("Pragma", "no-cache");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
}
