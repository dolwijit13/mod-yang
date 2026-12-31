export interface UserProfile {
  id: number;
  email: string;
  name: string | null;
  avatar_url: string | null;
  timezone: string;
  daily_notify_time: string;
  notify_on_zero: boolean;
}

export function applyNoStoreHeaders(headers: Headers): void {
  headers.set("Cache-Control", "no-store");
  headers.set("Pragma", "no-cache");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
}
