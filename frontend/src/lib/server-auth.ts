import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { UserProfile } from "./backend";
import { sessionCookieName } from "./cookies";
import { getDb } from "@/server/db/client";
import type { UserRow } from "@/server/db/schema";
import { serializeUserProfile } from "@/server/serializers";
import {
  getPendingChecklistCount,
  syncDueCustomReminders,
} from "@/server/services/alerts-sync";
import { authenticateSession } from "@/server/services/auth";
import { formatLocalDate } from "@/server/time";

export interface ServerAuthState {
  user: UserProfile;
  userRow: UserRow;
  pendingChecklistCount: number;
}

export const getServerAuth = cache(async (): Promise<ServerAuthState> => {
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookieName())?.value;

  if (!token) {
    redirect("/login");
  }

  let auth: Awaited<ReturnType<typeof authenticateSession>>;
  try {
    auth = await authenticateSession(token);
  } catch (err) {
    console.error(
      "[server-auth] authenticate_failed",
      err instanceof Error ? err.message : String(err)
    );
    redirect("/login?error=auth_failed");
  }

  if (!auth) {
    redirect("/login");
  }

  let pendingChecklistCount = 0;
  try {
    const db = getDb();
    const now = new Date();
    const today = formatLocalDate(now, auth.user.timezone);
    await syncDueCustomReminders(db, auth.user.id, today, now);
    pendingChecklistCount = await getPendingChecklistCount(db, auth.user, now);
  } catch {
    // Non-fatal badge count fallback
  }

  return {
    user: serializeUserProfile(auth.user),
    userRow: auth.user,
    pendingChecklistCount,
  };
});

export async function requireServerUser(): Promise<UserProfile> {
  return (await getServerAuth()).user;
}
