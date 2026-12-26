import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { backendFetch, type UserProfile } from "./backend";
import { sessionCookieName } from "./cookies";

export async function requireServerUser(): Promise<UserProfile> {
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

  const data = (await response.json()) as { user?: UserProfile };
  if (!data.user) {
    redirect("/login");
  }

  return data.user;
}
