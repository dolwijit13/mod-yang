import { NextRequest } from "next/server";
import {
  jsonOk,
  parseJsonBody,
  requireNestedObject,
  withAuthenticatedRequest,
} from "@/server/http";
import { authenticateSession } from "@/server/services/auth";
import { createCustomReminder, listCustomReminders } from "@/server/services/reminders";

export async function GET(request: NextRequest) {
  return withAuthenticatedRequest(request, authenticateSession, async ({ user }) => {
    const data = await listCustomReminders(user);
    return jsonOk(data, 200);
  });
}

export async function POST(request: NextRequest) {
  return withAuthenticatedRequest(request, authenticateSession, async ({ user }) => {
    const body = await parseJsonBody(request);
    const rawReminder = requireNestedObject(body, "custom_reminder");
    const result = await createCustomReminder(user, rawReminder);
    return jsonOk(result, 201);
  });
}
