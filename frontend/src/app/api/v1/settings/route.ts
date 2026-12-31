import { NextRequest } from "next/server";
import {
  jsonOk,
  parseJsonBody,
  requireNestedObject,
  withAuthenticatedRequest,
} from "@/server/http";
import { authenticateSession } from "@/server/services/auth";
import { updateUserSettings } from "@/server/services/settings";

export async function PATCH(request: NextRequest) {
  return withAuthenticatedRequest(request, authenticateSession, async ({ user }) => {
    const body = await parseJsonBody(request);
    const settingsInput = requireNestedObject(body, "settings");
    const updatedUser = await updateUserSettings(user, settingsInput);
    return jsonOk({ user: updatedUser }, 200);
  });
}
