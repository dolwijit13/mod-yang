import { NextRequest } from "next/server";
import { jsonOk, parsePositiveIntId, withAuthenticatedRequest } from "@/server/http";
import { authenticateSession } from "@/server/services/auth";
import { dismissAlertTask } from "@/server/services/checklist";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return withAuthenticatedRequest(request, authenticateSession, async ({ user }) => {
    const { id } = await context.params;
    const taskId = parsePositiveIntId(id);
    const result = await dismissAlertTask(user, taskId);
    return jsonOk(result, 200);
  });
}
