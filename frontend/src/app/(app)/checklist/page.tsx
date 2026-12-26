import { cookies } from "next/headers";
import { ChecklistWorkspace } from "@/components/checklist/ChecklistWorkspace";
import { backendFetch } from "@/lib/backend";
import { sessionCookieName } from "@/lib/cookies";
import type { ChecklistResponse } from "@/lib/types";

export default async function ChecklistPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookieName())?.value;

  let initialData: ChecklistResponse = {
    pending: [],
    snoozed: [],
    meta: { pending_count: 0, snoozed_count: 0, total_open: 0 },
  };

  if (token) {
    try {
      const res = await backendFetch("/api/v1/checklist", { token });
      if (res.ok) {
        initialData = (await res.json()) as ChecklistResponse;
      }
    } catch {
      // Fallback to empty checklist on transient backend error
    }
  }

  return <ChecklistWorkspace initialData={initialData} />;
}
