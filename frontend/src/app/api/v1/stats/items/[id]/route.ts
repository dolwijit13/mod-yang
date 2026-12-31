import { NextRequest } from "next/server";
import { jsonOk, parsePositiveIntId, withAuthenticatedRequest } from "@/server/http";
import { authenticateSession } from "@/server/services/auth";
import { getItemStats } from "@/server/services/stats";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return withAuthenticatedRequest(request, authenticateSession, async ({ user }) => {
    const { id } = await context.params;
    const itemId = parsePositiveIntId(id);
    const sp = request.nextUrl.searchParams;
    const data = await getItemStats(user, itemId, {
      month: sp.get("month"),
      months: sp.get("months") ?? "6",
    });
    return jsonOk(data, 200);
  });
}
