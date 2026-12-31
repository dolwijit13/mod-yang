import { NextRequest } from "next/server";
import { jsonOk, withAuthenticatedRequest } from "@/server/http";
import { authenticateSession } from "@/server/services/auth";
import { getChecklist } from "@/server/services/checklist";

export async function GET(request: NextRequest) {
  return withAuthenticatedRequest(request, authenticateSession, async ({ user }) => {
    const data = await getChecklist(user);
    return jsonOk(data, 200);
  });
}
