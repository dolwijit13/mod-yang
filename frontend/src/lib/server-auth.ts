import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { backendFetch, type UserProfile } from "./backend";
import { sessionCookieName } from "./cookies";

export interface ServerAuthState {
  user: UserProfile;
  pendingChecklistCount: number;
}

export const getServerAuth = cache(async (): Promise<ServerAuthState> => {
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookieName())?.value;

  if (!token) {
    redirect("/login");
  }

  let response: Response;
  try {
    response = await backendFetch("/api/v1/auth/me", {
      method: "GET",
      token,
    });
  } catch {
    redirect("/login?error=auth_failed");
  }

  if (!response.ok) {
    redirect("/login");
  }

  const data = (await response.json()) as {
    user?: UserProfile;
    pending_checklist_count?: number;
  };
  if (!data.user) {
    redirect("/login");
  }

  return {
    user: data.user,
    pendingChecklistCount:
      typeof data.pending_checklist_count === "number"
        ? data.pending_checklist_count
        : 0,
  };
});

export async function requireServerUser(): Promise<UserProfile> {
  return (await getServerAuth()).user;
}
