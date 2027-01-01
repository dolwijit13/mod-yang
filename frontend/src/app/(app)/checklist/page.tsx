import { Suspense } from "react";
import { ChecklistWorkspace } from "@/components/checklist/ChecklistWorkspace";
import { ChecklistSkeleton } from "@/components/ui/PageSkeletons";
import { getServerAuth } from "@/lib/server-auth";
import type { ChecklistResponse, CustomRemindersResponse } from "@/lib/types";
import { getChecklist } from "@/server/services/checklist";
import { listCustomReminders } from "@/server/services/reminders";

async function ChecklistContent() {
  const { userRow } = await getServerAuth();

  let initialData: ChecklistResponse = {
    pending: [],
    snoozed: [],
    meta: { pending_count: 0, snoozed_count: 0, total_open: 0 },
  };
  let initialReminders: CustomRemindersResponse = {
    reminders: [],
    meta: { active_count: 0, due_count: 0, total_count: 0 },
  };

  try {
    const [checklistData, remindersData] = await Promise.all([
      getChecklist(userRow),
      listCustomReminders(userRow),
    ]);
    initialData = checklistData;
    initialReminders = remindersData;
  } catch (err) {
    console.error(
      "[checklist/page] load_failed",
      err instanceof Error ? err.message : String(err)
    );
  }

  return (
    <ChecklistWorkspace
      initialData={initialData}
      initialReminders={initialReminders}
    />
  );
}

export default function ChecklistPage() {
  return (
    <Suspense fallback={<ChecklistSkeleton />}>
      <ChecklistContent />
    </Suspense>
  );
}
