import { eq } from "drizzle-orm";
import type { UserProfile } from "@/lib/backend";
import { getDb, type Db } from "../db/client";
import { users, type UserRow } from "../db/schema";
import { ValidationError } from "../errors";
import { parseBooleanParam } from "../http";
import { serializeUserProfile } from "../serializers";
import { isValidIanaTimezone } from "../time";

const DAILY_NOTIFY_TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export async function updateUserSettings(
  user: UserRow,
  rawSettings: Record<string, unknown>,
  options: { db?: Db; now?: Date } = {}
): Promise<UserProfile> {
  const db = options.db ?? getDb();
  const now = options.now ?? new Date();

  const updates: {
    timezone?: string;
    daily_notify_time?: string;
    notify_on_zero?: boolean;
    updated_at: Date;
  } = { updated_at: now };

  if ("timezone" in rawSettings && rawSettings.timezone !== undefined) {
    const tz = typeof rawSettings.timezone === "string" ? rawSettings.timezone.trim() : "";
    if (!tz || !isValidIanaTimezone(tz)) {
      throw new ValidationError("Timezone is not a valid IANA timezone");
    }
    updates.timezone = tz;
  }

  if ("daily_notify_time" in rawSettings && rawSettings.daily_notify_time !== undefined) {
    const timeStr =
      typeof rawSettings.daily_notify_time === "string"
        ? rawSettings.daily_notify_time.trim()
        : "";
    if (!DAILY_NOTIFY_TIME_RE.test(timeStr)) {
      throw new ValidationError("Daily notify time must be in HH:MM format");
    }
    updates.daily_notify_time = timeStr;
  }

  if ("notify_on_zero" in rawSettings && rawSettings.notify_on_zero !== undefined) {
    updates.notify_on_zero = parseBooleanParam(rawSettings.notify_on_zero);
  }

  const [updated] = await db
    .update(users)
    .set(updates)
    .where(eq(users.id, user.id))
    .returning();

  return serializeUserProfile(updated ?? user);
}
