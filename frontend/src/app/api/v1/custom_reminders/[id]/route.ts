import { NextRequest } from "next/server";
import {
  jsonOk,
  parseJsonBody,
  parsePositiveIntId,
  requireNestedObject,
  withAuthenticatedRequest,
} from "@/server/http";
import { authenticateSession } from "@/server/services/auth";
import { deleteCustomReminder, updateCustomReminder } from "@/server/services/reminders";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return withAuthenticatedRequest(request, authenticateSession, async ({ user }) => {
    const { id } = await context.params;
    const reminderId = parsePositiveIntId(id);
    const body = await parseJsonBody(request);
    const rawReminder = requireNestedObject(body, "custom_reminder");
    const result = await updateCustomReminder(user, reminderId, rawReminder);
    return jsonOk(result, 200);
  });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return withAuthenticatedRequest(request, authenticateSession, async ({ user }) => {
    const { id } = await context.params;
    const reminderId = parsePositiveIntId(id);
    await deleteCustomReminder(user.id, reminderId);
    return jsonOk({ status: "deleted" }, 200);
  });
}
