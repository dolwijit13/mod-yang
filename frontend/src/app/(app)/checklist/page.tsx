import { cookies } from "next/headers";
import { ChecklistWorkspace } from "@/components/checklist/ChecklistWorkspace";
import { backendFetch } from "@/lib/backend";
import { sessionCookieName } from "@/lib/cookies";
import type { ChecklistResponse, CustomRemindersResponse } from "@/lib/types";

export default async function ChecklistPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookieName())?.value;

  let initialData: ChecklistResponse = {
    pending: [],
    snoozed: [],
    meta: { pending_count: 0, snoozed_count: 0, total_open: 0 },
  };
  let initialReminders: CustomRemindersResponse = {
    reminders: [],
    meta: { active_count: 0, due_count: 0, total_count: 0 },
  };

  if (token) {
    try {
      const [checklistRes, remindersRes] = await Promise.all([
        backendFetch("/api/v1/checklist", { token }),
        backendFetch("/api/v1/custom_reminders", { token }),
      ]);
      if (checklistRes.ok) {
        initialData = (await checklistRes.json()) as ChecklistResponse;
      }
      if (remindersRes.ok) {
        initialReminders = (await remindersRes.json()) as CustomRemindersResponse;
      }
    } catch {
      // Fallback to empty lists on transient backend error
    }
  }

  return (
    <ChecklistWorkspace
      initialData={initialData}
      initialReminders={initialReminders}
    />
  );
}
