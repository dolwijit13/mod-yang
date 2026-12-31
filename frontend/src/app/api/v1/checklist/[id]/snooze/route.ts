import { NextRequest } from "next/server";
import {
  jsonOk,
  parseJsonBody,
  parsePositiveIntId,
  withAuthenticatedRequest,
} from "@/server/http";
import { authenticateSession } from "@/server/services/auth";
import { snoozeAlertTask } from "@/server/services/checklist";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return withAuthenticatedRequest(request, authenticateSession, async ({ user }) => {
    const { id } = await context.params;
    const taskId = parsePositiveIntId(id);
    const body = await parseJsonBody(request);
    const result = await snoozeAlertTask(user, taskId, body.days);
    return jsonOk(result, 200);
  });
}
